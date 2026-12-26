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
import finekit  # noqa: E402
from alienkit import seam_light  # noqa: E402
from forgekit import (  # noqa: E402
    Sheet, balcony, bar, beam, bent, block, cable, cast, casting, chain, chimney, claw, clot, crust, drip, drum, ember, gantry, gauge, gear, hoop, ladder,
    limb, member, metres, molten, oven, piping, ram, scab, section, spline, strap, stud, studs, tank, valve, windows,
)  # fmt: skip
from shipkit import (  # noqa: E402
    ACCENT, BARE, ENGINE, HEART, HIDDEN, HORN, HOT, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, STRIP, Curve, Geo, Loft, Model, Plane, box,
    lathe, look, matrix, move, pipe, plate, prism, rotate, skin, slab, unit, vec,
)  # fmt: skip
from stationkit import truss  # noqa: E402

model = Model("boss_forge_titan", fine=0.26)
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
        (0, section(30, 14, 24, 8)), (14, section(36, 17, 27, 10)), (38, section(45, 21, 29, 12)), (74, section(51, 23, 30, 13)),
        (98, section(52, 21, 29, 13)),
        (110, section(45, 16, 25, 12)), (117, section(32, 11, 18, 9)),
    ],
    m=look((0, -28, -1), UP, (0, 0, 1)),
)  # fmt: skip


def torso():
    def pick(bay, facet):
        if facet == 3:
            return {"code": PRIMARY if bay % 2 else SECONDARY, "split": 4 - bay % 2}
        if facet == 7:
            return {"code": (SECONDARY, PRIMARY)[bay % 2], "split": 3, "ribs": False}
        if bay == 3 and facet in (1, 5):
            return None if facet == 1 else {"code": PRIMARY}
        return iron(0.35, 0.03)(bay, facet)

    def wraps(bay):
        if 2 <= bay <= 4:  # the furnace is in front
            return ((0.0, 0.9), (0.9, 2.0), (2.0, 3.0), (3.0, 4.0), (4.0, 5.0), (5.0, 6.1), (6.1, 7.0)) if bay != 3 else ((0.0, 1.3), (1.3, 1.95),
                    (1.95, 3.0), (3.0, 4.0), (4.0, 5.3), (5.3, 7.0))
        return ((7.0, 8.0), (0.0, 1.45), (1.45, 3.0), (3.0, 4.0), (4.0, 5.55), (5.55, 7.0)) if bay != 1 else ((7.0, 8.0), (0.0, 1.0), (1.0, 2.0),
                (2.0, 3.0), (3.0, 4.0), (4.0, 5.0), (5.0, 6.0), (6.0, 7.0))

    cast(hull, TORSO, [0.5, 11, 25, 45, 66, 84, 99, 110, 116.5], pick, rng, gap=0.5, height=1.7, bevel=0.55, inset=1.6, wraps=wraps, rivet=0.6)
    for z in (11, 66, 99):
        ember(hull, TORSO, z, 1.6, 0.35, 0.6)
    for z in (25, 84):  # belts
        strap(hull, TORSO, [(z, b) for b in np.linspace(0.05, 6.95, 40)], 4.4, 2.9, SECONDARY, 0.55, base=-0.5, rivet=0.55, spacing=5.4, step=4)
        strap(hull, TORSO, [(z, b) for b in np.linspace(0.05, 6.95, 40)], 1.5, 3.4, HOT, 0.35, base=2.4, step=4)
    # Collar of the neck: bolted rings, rams that hold the head up, braces to the shoulders
    neck = look((0, 0, 0), UP, (0, 0, 1))
    lathe(hull, [(83, 27.5), (84.4, 27.5), (85, 28.2), (86.6, 28.2), (87.2, 27.4), (87.6, 25.4), (88.8, 24.8), (90, 24.6), (90.4, 23.4), (90.6, 21.2),
            (91.6, 20.6), (93.6, 19.6), (94.4, 18.6), (94.4, 16.4), (91, 15.6)], neck, 30,
          codes=[SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, PRIMARY, PRIMARY, HOT, HOT, SECONDARY, SECONDARY, BARE, SECONDARY, MACHINERY],
          squash=(1, 0.86),
          wear=[0, 0.2, 0.9, 0.9, 0.4, 0.2, 0.7, 0.7, 0.4, 0.4, 0.2, 0.7, 0.9, 0.8, 0], cap=(False, True))  # fmt: skip
    for k in range(28):
        t = 2 * math.pi * k / 28
        stud(hull, neck @ move(math.cos(t) * 26.3, math.sin(t) * 26.3 * 0.86, 87.5) @ rotate("x", 90), 0.62, BARE, True, 0.7)
    for s in (1, -1):
        for x, z in ((21, 9), (23, -8)):
            ram(hull, (s * (x + 13), 86, z * 1.5), (s * (x - 5.5), 92.5, z * 0.8), 1.5, 0.5)
        for k in range(3):
            bent(hull, [(s * 17, 88, -13 - 2 * k), (s * (26 + 2 * k), 95 - k, -15 - 2 * k), (s * (38 + 2 * k), 90, -13 - 2 * k),
                    (s * (44 + 2 * k), 80, -10 - 2 * k)], [(0, 1.1), (1, 1.1)], 9, (RUBBER, HOT, RUBBER)[k])
        block(hull, (13, 5, 17), move(s * 40, 88.6, 0) @ rotate("z", -s * 9), 2.4, SECONDARY, 0.6, panel=0.7)


def furnace_front():
    """Housing of the furnace, and the torn frame that the chest plates leave behind."""
    m = look((0, 34, 0), (0, 0, 1))
    lathe(hull, [(12, 29.6), (17, 30.2), (17.4, 31), (19.4, 31), (19.8, 30.2), (22.6, 29.6), (24.2, 28.8), (25, 27.4), (25.2, 26), (25, 24.8),
            (23.6, 24.2), (22.6, 23.3), (21, 23.3), (20.4, 22.8), (12, 22.5), (6, 22)], m, 40,
          codes=[SECONDARY, SECONDARY, BARE, SECONDARY, HOT, HOT, BARE, SECONDARY, SECONDARY, HOT, HOT, SECONDARY, SECONDARY, MACHINERY, MACHINERY],
          wear=[0, 0.1, 0.9, 0.9, 0.1, 0.2, 0.7, 1, 0.8, 0.9, 0.3, 0.7, 0.7, 0, 0, 0],
          cap=(False, False), tone=0.6)  # fmt: skip
    for k in range(30):
        t = 2 * math.pi * (k + 0.5) / 30
        stud(hull, m @ move(math.cos(t) * 26, math.sin(t) * 26, 25.1) @ rotate("x", 90), 0.55, BARE, True, 0.7)
    for k in range(12):  # tuyeres: nozzles that blow air into the fire, fed from pipes round the housing
        t = math.radians(30 * k + 15)
        c, n = math.cos(t), math.sin(t)
        nozzle = look(m[:3, 3] + (c * 31.5, n * 31.5, 21.5), (-c, -n, 0.12))
        lathe(hull, [(-1.5, 1.7), (0.2, 1.7), (0.3, 2.3), (1.0, 2.3), (1.1, 1.6), (3.4, 1.35), (3.5, 1.9), (4.2, 1.9), (4.3, 1.1), (7, 0.95)], nozzle,
                12, codes=[SECONDARY, SECONDARY, BARE, SECONDARY, HOT, SECONDARY, BARE, SECONDARY, HOT],
              wear=[0, 0, 0.9, 0.9, 0.1, 0.1, 0.9, 0.9, 0, 0], cap=(False, False))  # fmt: skip
        if abs(c) < 0.8:
            stud(hull, nozzle @ move(0, 2.0, -0.4), 0.7, BARE, True, 1.2)
    for s in (1, -1):  # clear of the doors, which swing out at both sides
        turn = np.radians(np.linspace(36, 144, 13))
        piping(hull, [(math.cos(t) * 33.6, 34 + s * math.sin(t) * 33.6, 20.5) for t in turn], 2.3, HOT, flanges=(0.16, 0.5, 0.84),
                straps=(0.33, 0.67), tone=0.4)
        for x in (-1, 1):
            piping(hull, [(x * math.cos(turn[0]) * 33.6, 34 + s * math.sin(turn[0]) * 33.6, 20.5), (x * 31, 34 + s * 16.5, 20.0),
                    (x * 35, 34 + s * 13.5, 17)], 2.3, HOT, tone=0.4)

    def frame(geo):
        # Ribs of the breast that carry a plate: they end in stumps
        for (x0, y0, z0), (x1, y1, z1), w in (
            ((27, 66, 21), (49, 74, 22), 3.2), ((48, 76, 21), (52, 40, 22), 3.0), ((51, 42, 21), (45, 8, 18), 3.0), ((46, 9, 18), (22, 4, 20), 3.0),
            ((20, 5, 20), (5, 3, 22), 2.6),
            ((5, 74, 22), (28, 67, 22), 3.0),
        ):  # fmt: skip
            loft, long = limb((x0, y0, z0), (x1, y1, z1), [(0, w, w, w, 0.9), (0.5, w * 0.82, w * 0.9, w, 0.8), (1, w * 0.85, w * 0.85, w, 0.8)])
            member(geo, loft, SECONDARY, 0.5, 0.4)
            for k in range(3):
                strap(geo, loft, [(long * (0.2 + 0.3 * k), b) for b in np.linspace(5.4, 9.6, 8)], 2.0, 0.6, BARE, base=-0.4, step=1.6)
            studs(geo, loft, [(1, 6.9), (1, 8.1), (long - 1, 8.1), (long - 1, 6.9)], 0.9, 3.6, 0, 0.42, edges=(1, 3))
        for x, y, turn in ((50, 56, 0.4), (49, 24, -0.2), (38, 76, 1.3), (34, 4, -1.2), (14, 72, 1.7)):
            # Mounts: a buffer on a stump, with torn iron around it that still glows
            p = vec(x, y, 24)
            lathe(geo, [(-6, 3.4), (-3, 3.0), (-2.8, 3.9), (-1.6, 3.9), (-1.4, 2.7), (2.6, 2.5), (3.0, 2.9), (3.5, 3.5), (5.6, 3.5), (6.2, 3.1),
                    (6.4, 2.0), (6.0, 1.7), (6.0, 0)], look(p, (0.1, 0, 1)), 15,
                  codes=[SECONDARY, SECONDARY, SECONDARY, BARE, HOT, HOT, RUBBER, SECONDARY, SECONDARY, BARE, SECONDARY, HOT], wear=[0, 0.1, 0.9, 0.9,
                  0.2, 0.2, 0.6, 0.9, 0.9, 1, 0.8, 0.3, 0])
            for k in range(6):
                stud(geo, look(p, (0.1, 0, 1)) @ rotate("z", 60 * k) @ move(3.3, 0, -1.6) @ rotate("x", 90), 0.32, BARE, True)
            for k in range(3):
                a = turn + k * 0.7
                q = p + vec(math.cos(a) * 5, math.sin(a) * 5, -1)
                tip = q + vec(math.cos(a) * (6.5 - k), math.sin(a) * (6.5 - k), 3.5 + 1.5 * k)
                torn = Sheet(lambda u, v, q=q, a=a, tip=tip: q + np.asarray(u)[:, None] * unit(tip - q) + np.asarray(v)[:, None] * vec(-math.sin(a),
                        math.cos(a), 0) + (0.05 * np.asarray(u) ** 2)[:, None] * vec(0, 0, 1), (0, 0, 1), (0.05, 0.05))
                edge = [(-1, -2.6), (3.2, -2.4), (4.6, -1.3), (6.4, -1.7), (8.6 - k, -0.4), (10.4 - k, 0.7), (7.6, 1.2), (6.8, 2.2), (4.4, 1.9),
                        (3.4, 2.9), (-1, 2.6)]
                plate(geo, torn, edge, [(0.2, -0.9, 1), (0, -0.4, 0.8), (0, 0.2, 0.8), (0.35, 0.6, 1)], HOT, da=2.4, tone=0.3 + 0.2 * k)
        # Chute that spits out the cores, aimed at `mouth_l/r`
        chute = look((22, -10, 15), (-2, 18, 47))
        lathe(geo, [(-6, 9.6), (3.6, 9.8), (4.0, 10.9), (4.4, 11.2), (7.8, 11.2), (8.2, 10.9), (8.6, 9.8), (12, 9.5), (12.2, 10.1), (13.4, 10.1),
                (13.6, 9.5), (19, 9.3), (19.4, 10.4), (20, 10.8), (24.2, 10.9), (25.2, 10.4), (25.6, 9.6), (25.2, 8.8), (23, 8.4), (17, 8.2),
                (9, 7.8)], chute, 24,
              codes=[SECONDARY, SECONDARY, BARE, SECONDARY, BARE, SECONDARY, PRIMARY, SECONDARY, SECONDARY, SECONDARY, PRIMARY, SECONDARY, HOT, HOT,
              BARE, BARE, HOT, HOT, HOT, HOT],
              wear=[0, 0, 0.6, 0.9, 0.9, 0.6, 0, 0.1, 0.8, 0.8, 0.1, 0.1, 0.6, 0.8, 0.5, 1, 1, 0.8, 0.5, 0.2, 0], cap=(False, False), tone=0.45)  # fmt: skip
        for k in range(14):
            stud(geo, chute @ rotate("z", 360 / 14 * k) @ move(10.4, 0, 8.0) @ rotate("x", 90), 0.55, BARE, True)
        for k in range(8):  # rifling, worn bright by the cores
            slab(geo, (0.5, 0.8, 13), chute @ rotate("z", 45 * k + 10) @ matrix(vec(7.95, 0, 17.5), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1)), BARE)
        molten(geo, chute @ move(0, 0, 11.6), 8.1, rng, 22, 0.42, 6, 0.3)
        for k in range(7):  # slag that froze at the lip
            t = math.radians(200 + 24 * k + 6 * math.sin(k * 3))
            p = (chute @ vec(math.cos(t) * 9.4, math.sin(t) * 9.4, 24.6, 1))[:3]
            drip(geo, p, 4 + 2.6 * math.sin(k * 2.2) ** 2, 0.75, finekit.DICE, (0, -1, 0.1), heat=0.55)
        ram(geo, (33, -14, 14), (30, -3, 34), 1.5)
        cable(geo, [(26, 58, 20), (34, 62, 26), (42, 56, 27), (50, 48, 22)], 1.3, HOT, 7)
        cable(geo, [(27, 20, 20), (34, 14, 26), (40, 16, 26), (47, 22, 20)], 1.1, MACHINERY, 7)
        cable(geo, [(33, 62, 20), (39, 66, 25), (45, 62, 26), (51, 54, 22)], 0.8, RUBBER, 7)
        windows(geo, Plane(matrix(vec(42, 40, 20.6), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0))), [(a, b) for a in np.arange(-10, 14, 4) for b in (-1,
                4)], rng, 1.3, 0.6)

    both(frame)
    # A blast pipe on each side from the hips up into the furnace
    for s in (1, -1):
        piping(hull, [(s * 10, -13, 15), (s * 12, -10, 22), (s * 13, 0, 24), (s * 12, 7, 24), (s * 11, 12, 20)], 2.4, HOT, flanges=(0.34, 0.72), tone=0.4)
    # Fire box
    fire = model.part("furnace")
    lathe(fire, [(12, 22.2), (21.0, 22.0), (21.6, 14), (22.4, 6), (22.6, 0)], m, 36, codes=[HIDDEN, ENGINE, HEART, HEART], emit=[0.4, 0.55, 1, 1, 1],
            cap=(False, False))
    for r, z, w in ((7.5, 28.2, 1.0), (14.6, 26.0, 1.0), (21.6, 22.6, 0.9)):
        lathe(fire, [(z + w * math.sin(x) * 1.2, r + w * math.cos(x)) for x in np.linspace(0, 2 * math.pi, 9)], m, 32, HOT, wear=[0.2, 0.9, 0.9, 0.6,
                0.2, 0, 0, 0, 0.2], cap=(False, False), tone=0.9)
    for k in range(12):
        t = 2 * math.pi * k / 12
        out = vec(math.cos(t), math.sin(t), 0)
        for r0, z0, r1, z1 in ((3 if k % 3 == 0 else 7.5, 29 if k % 3 == 0 else 28.2, 14.6, 26.2), (14.6, 26.2, 22.8, 21.8)):
            bar(fire, vec(0, 34, z0) + out * r0, vec(0, 34, z1) + out * r1, 0.72, 1.2, HOT, 0.7, (0, 0, 1), bevel=0.25)
        for r, z in ((14.6, 27.3), (7.5, 29.4)):
            stud(fire, look(vec(0, 34, z) + out * r, (0, 0, 1)) @ rotate("x", 90), 0.75, BARE, True)
        if k % 2:  # slag between the bars
            clot(fire, look(vec(0, 34, 25.5) + out * 18, out + (0, 0, 1)), (1.3, 1.1, 2.0), finekit.DICE, 1.0)
    lathe(fire, [(26, 4.0), (28.6, 4.0), (29.0, 3.6), (29.6, 3.4), (30.2, 2.6), (30.4, 1.6), (30.0, 1.2), (30, 0)], m, 16, codes=[HOT, BARE, HOT, HOT,
            BARE, HOT, HOT], wear=[0, 0.9, 0.9, 0.5, 0.9, 0.9, 0.3, 0], cap=(False, False), tone=0.9)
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
            casting(geo, shape, [(a0, 0.12), (a0, 0.97), (a1, 0.97), (a1, 0.12)], 1.3, (SECONDARY, HOT)[k % 2], 0.4 + 0.1 * k, radius=1.0, edge=0.4,
                    border=1.0, sink=0.35, dome=0.5, base=-1.6, da=8.75, db=0.16, rivet=0.36, spacing=3.2, edges=(1,))
            seam_light(geo, shape, [(a0 - 0.8, b) for b in np.linspace(0.12, 0.94, 6)], 1.0, 0.8, lift=0.15)
            strap(geo, shape, [((a0 + a1) / 2, b) for b in np.linspace(0.2, 0.92, 9)], 1.7, 2.0, SECONDARY, 0.6, base=0.4, rivet=0.4, spacing=4.2, step=2)
        rim = [(a, 0.985) for a in np.linspace(4, 176, 26)]
        strap(geo, shape, rim, 1.5, 1.7, BARE, 0.5, base=-1.6, step=2.4)
        lathe(geo, [(-13, 1.6), (-12.8, 2.3), (-8.2, 2.3), (-8, 1.7), (-4.8, 1.7), (-4.6, 2.4), (4.6, 2.4), (4.8, 1.7), (8, 1.7), (8.2, 2.3),
                (12.8, 2.3), (13, 1.6)], look((s * 24.2, 34, 22), UP, (0, 0, 1)), 14,
              codes=[SECONDARY, SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, SECONDARY],
              wear=[1, 0.6, 0.6, 0.3, 0.3, 0.8, 0.8, 0.3, 0.3, 0.6, 0.6, 1])  # fmt: skip
        model.pivot(name, (s * 24.2, 34, 22))


def hips():
    waist = look((0, -28, 0), (0, -1, 0), (0, 0, 1))
    lathe(hull, [(-4, 27), (-0.6, 27), (0, 26.4), (1, 24), (7, 23), (8, 25)], waist, 32, codes=[SECONDARY, BARE, HOT, MACHINERY, SECONDARY],
            wear=[0, 0.8, 1, 0, 0, 1], cap=(False, False))
    gear(hull, waist @ move(0, 0, 3.6), 29, 4.4, 30, HOT, tone=0.3)
    hoop(hull, waist, 24, 6.6, 0.8, 1.2, 28, 0.7)
    for k in range(10):  # hoses that carry the pressure down past the turning ring
        t = math.radians((-62, -40, 40, 62, 118, 140, 162, 198, 220, 242)[k])
        out = vec(math.sin(t), 0, math.cos(t))
        bent(hull, [out * 25 + (0, -19, -1), out * 33 + (0, -21, -1), out * 35.5 + (0, -28, -1), out * 33 + (0, -35.5, -1), out * 24 + (0, -39, -1)],
                [(0, 1.9), (0.08, 1.9), (0.09, 1.25), (0.91, 1.25), (0.92, 1.9), (1, 1.9)], 10,
             codes=[SECONDARY, SECONDARY, (RUBBER, HOT)[k % 3 == 1], SECONDARY, SECONDARY], wear=[0.3, 0.9, 0.1, 0.1, 0.9, 0.3])  # fmt: skip
    pelvis, _ = limb((0, -31, -1), (0, -66, -1), [(0, 25, 19, 22, 7), (0.25, 34, 22, 25, 9), (0.72, 31, 21, 24, 9), (1, 15, 14, 15, 6)])

    def pick(bay, facet):
        if facet == 7:
            return {"code": (SECONDARY, PRIMARY, SECONDARY)[bay], "split": (1, 3, 1)[bay], "ribs": False}
        if facet == 3:
            return {"code": (SECONDARY, PRIMARY)[bay % 2], "split": 2}
        return iron(0.3)(bay, facet)

    cast(hull, pelvis, [0.5, 9, 23, 34.5], pick, rng, gap=0.5, height=1.5, bevel=0.5, inset=1.5, rivet=0.55,
         wraps=lambda bay: ((7.0, 8.0), (0.0, 1.5), (1.5, 3.0), (3.0, 4.0), (4.0, 5.5), (5.5, 7.0)))  # fmt: skip
    # Fire door in the belly, with a grate and a hood
    door = Plane(matrix(vec(0, -47.5, 26.2), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    oven(hull, door, [(-6, -9.5), (-6, 9.5), (6, 8), (6, -8)], 1.7, 1.0, 2.4, ENGINE, 0.3, SECONDARY, BARE, radius=2.2, tone=0.6, rivet=0.42,
            spacing=3.4, da=3, db=3)
    for k in range(6):
        x = (k - 2.5) * 2.5
        bent(hull, [(x, -42.4, 25.8), (x, -47.5, 27.0), (x * 0.92, -52.6, 25.8)], [(0, 0.8), (0.15, 0.8), (0.16, 0.5), (0.84, 0.5), (0.85, 0.8),
                (1, 0.8)], 8, codes=[SECONDARY, SECONDARY, HOT, SECONDARY, SECONDARY])
    for s in (1, -1):
        valve(hull, matrix(vec(s * 15.5, -46, 24.4), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)), 2.0)
        gauge(hull, matrix(vec(s * 15.5, -52, 24.0), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)), 1.6)
        piping(hull, [(s * 26, -38, 21), (s * 24, -37, 26), (s * 15, -37.5, 27), (s * 4, -37.5, 26.5), (s * 2, -37.5, 22)], 1.2, HOT, flanges=(0.3, 0.7))
        chain(hull, [(s * 20, -58, 22.5), (s * 14, -67, 26), (s * 5, -68, 26.5), (s * 0.5, -62, 24)], 0.42, 3.0)
    # An apron of plates in front, like the guard of a smith
    lathe(hull, [(-22, 0.9), (22, 0.9)], look((0, -61, 22), (1, 0, 0)), 10, BARE)
    for k in range(5):
        x, z = (k - 2) * 8.4, 21 - abs(k - 2) * 1.2
        face = Plane(matrix(vec(x, -72, z), vec(1, 0, 0), vec(0, 0.12, 1), vec(0, -1, 0.12)))
        drop = 14 - abs(k - 2) * 2
        casting(hull, face, [(-9, -3.7), (drop - 5, -3.7), (drop, 0), (drop - 5, 3.7), (-9, 3.7)], 1.1, (PRIMARY, SECONDARY)[k % 2], 0.3 + 0.12 * k,
                radius=1.0, edge=0.35, border=1.0, sink=0.35, dome=0.4, base=-0.9, da=4, db=2.6, rivet=0.36, spacing=3.4)
        for j in (-2.2, 2.2):
            lathe(hull, [(-0.9, 1.3), (-0.7, 1.55), (0.7, 1.55), (0.9, 1.3)], look((x + j, -61, 22), (1, 0, 0)), 12, SECONDARY, wear=[1, 0.7, 0.7, 1])
        strap(hull, face, [(-7.5, 0), (drop - 5, 0)], 1.1, 1.6, HOT, 0.4, base=0.4)


# --- head -----------------------------------------------------------------------------------


def pow_(x, k):
    return np.sign(x) * np.abs(x) ** k


def mask(y, t):
    """The sides of the head as a surface: height, and the angle round it from the front in degrees."""
    r = np.radians(t)
    k = np.interp(y, (84, 90, 97, 104, 114), (0.54, 0.68, 0.87, 1.0, 0.97))
    return np.stack([19.3 * pow_(np.sin(r), 0.78) * k, y, 3 + 26 * pow_(np.cos(r), 0.72) * np.interp(y, (84, 92, 104, 114), (0.90, 0.97, 1.0, 0.98))], -1)


FACE = Sheet(mask, lambda p: p - np.stack([np.zeros(len(p)), p[:, 1], np.full(len(p), 2.0)], -1), (0.02, 0.1))


HELM_WIDE = Curve((78, 82, 86, 92, 100, 108, 118), (5.0, 6.6, 8.6, 12.4, 16.6, 18.8, 19.4))
HELM_SWEEP = Curve((78, 86, 94, 104, 118), (15.5, 15.2, 13.6, 9.6, 9.0))
HELM_RIDGE = Curve((78, 82, 88, 96, 106, 113, 118), (25.0, 27.5, 30.0, 31.2, 31.4, 30.6, 28.6))


def helm(y, q):
    """The front, like the visor of a great helm: a prow that narrows to the chin. `q` is the share of
    its half width, so lines of one q run together downwards."""
    return np.stack([HELM_WIDE(y) * q, y, HELM_RIDGE(y) - HELM_SWEEP(y) * np.abs(q) ** 1.5], -1)


HELM = Sheet(helm, lambda p: p - np.stack([np.zeros(len(p)), p[:, 1], np.full(len(p), 4.0)], -1), (0.05, 0.004))


def brow(q):
    """Lower edge of the brow: down in the middle, up at the temples. That is what makes him glare, and it
    is steep enough to be a V from far below, too."""
    return 102.6 + 11.2 * np.abs(q) ** 0.95


def lid(q):
    """Upper edge of the cheeks. Between it and the brow lies the slit."""
    return brow(q) - 2.7 - 0.6 * np.abs(q)


def hood(v, u):
    """The helmet: `v` runs from its lip over the crown to the back, `u` from side to side. It falls to
    both sides like a roof."""
    u = np.clip(u, -1.3, 1.3)
    lip, back = 30.2 - 16.0 * np.abs(u) ** 1.9, -11.0 + 1.5 * u * u
    high = 113.0 + 10.8 * np.sin(np.clip(v, 0, 1.2) * 2.05) ** 0.8 * (1 - 0.26 * np.abs(u) - 0.22 * u * u) - 1.0 * u * u
    return np.stack([21.4 * np.sin(u * 1.25) / math.sin(1.25), high, lip * (1 - v) + back * v], -1)


HOOD = Sheet(hood, lambda p: p - np.array([0, 104.0, 6.0]), (0.004, 0.004))


def scoop(a, q):
    """The jaw, a bucket under the prow: `a` from its cutting edge (0) down under the chin (1)."""
    f = np.asarray(a) * math.pi / 2
    k = 1 - 0.45 * (1 - np.cos(f))
    return np.stack([13.6 * q * k, 88.2 - 0.9 * np.abs(q) + 2.6 * np.abs(q) ** 3 - 7.4 * np.sin(f), 4 + (28.6 - 17.0 * np.abs(q) ** 1.5) * k], -1)


JAW = Sheet(scoop, lambda p: p - np.array([0, 90.0, 4.0]), (0.01, 0.004))


def blade(geo, spine, facing, heights, wide, code=SECONDARY, edge=BARE):
    """Keel along a line: broad at its foot, hollow ground, with an edge that is worn bright."""
    way = unit(np.gradient(spine, axis=0))
    isle, rings = Geo.new_isle(), []
    for p, n, d, h, w in zip(spine, facing, way, heights, wide):
        side = unit(np.cross(n, d))
        row = [(-w, -1.6, 0), (-w * 0.86, h * 0.12, 0.3), (-w * 0.42, h * 0.55, 0.1), (-w * 0.2, h * 0.86, 0.6), (-0.07, h, 1),
               (0.07, h, 1), (w * 0.2, h * 0.86, 0.6), (w * 0.42, h * 0.55, 0.1), (w * 0.86, h * 0.12, 0.3), (w, -1.6, 0)]
        rings.append([geo.vert(p + side * x + n * y, wear) for x, y, wear in row])
    for a, b in zip(rings, rings[1:]):
        for k in range(10):
            j = (k + 1) % 10
            geo.face((a[k], a[j], b[j], b[k]), HIDDEN if k == 9 else edge if k in (3, 4, 5) else code, isle, 0.55)
    geo.face(rings[0], code, isle, 0.55)
    geo.face(rings[-1], code, isle, 0.55)


def head():
    geo = model.part("head")
    dice = np.random.default_rng(9)
    skull = Loft(
        [
            (-12, [(8, 118), (15, 112), (13, 96), (8, 90)]), (0, [(12, 121), (18.5, 114), (16, 97), (8, 89)]),
            (9, [(12, 119), (17, 112), (14, 98), (7, 88)]), (14.5, [(7, 115), (11, 110), (8, 99), (4, 89)]),
        ],
        bulge=(0.16, 0.03, 0.16, 0.03, 0.03),
    )  # fmt: skip

    def pick(bay, facet):
        return iron(0.4, 0, 0.0)(bay, facet)

    skin(geo, skull, -0.6, 9, MACHINERY, sub=3)
    cast(geo, skull, [-11.5, -2, 7], pick, rng, gap=0.35, height=1.1, bevel=0.35, inset=1.0, rivet=0.3)
    for k in range(5):  # bellows of the neck
        lathe(geo, [(83.5 + k * 1.7, 12.4), (84.0 + k * 1.7, 13.6), (84.6 + k * 1.7, 13.6), (85.1 + k * 1.7, 12.4)], look((0, 0, 2), UP, (0, 0, 1)),
                22, RUBBER, wear=[0, 0.5, 0.5, 0], cap=(False, False))

    # Helmet: plates in three rows from the lip to the back, a crest over the middle
    def shell(v0, v1, u0, u1, high, code, tone=0.5, rivet=0.34, edges=None, **more):
        casting(geo, HOOD, [(v0, u0), (v0, u1), (v1, u1), (v1, u0)], high, code, tone, radius=1.6, edge=0.4, border=0.95, sink=0.35, dome=0.35,
                base=-1.6, da=0.12, db=0.17, gap=0.16, rivet=rivet, spacing=2.6,
                edges=edges, **more)  # fmt: skip

    for s in (1, -1):
        for v0, v1, breaks, high in ((0.02, 0.25, (0.05, 0.52, 1.0), 1.9), (0.25, 0.58, (0.05, 0.40, 0.98), 1.3), (0.58, 0.98, (0.05, 0.55, 0.94), 1.0)):
            for k, (u0, u1) in enumerate(zip(breaks, breaks[1:])):
                u0, u1 = sorted((s * u0, s * u1))
                shell(v0, v1, u0, u1, high, PRIMARY if (k + round(v0 * 4)) % 3 == 1 else SECONDARY, 0.4 + 0.12 * k, edges=(0, 2),
                        rim=HOT if v0 < 0.1 else None)
        finekit.dress(geo, HOOD, 0.42, s * 0.70, 5.0, 4.4, 1.0, 1.3, codes=(SECONDARY,), kinds=("vent",), turn=0)
        finekit.dress(geo, HOOD, 0.78, s * 0.30, 4.0, 4.6, 0.9, 1.0, codes=(SECONDARY,), kinds=("hatch",), turn=0)
    # Crest: a saw-backed keel that comes over the crown, splits the visor and ends in the grate
    crown = np.linspace(0.97, 0.03, 22)
    front = np.linspace(112.6, 84.5, 13)
    top, down = HOOD.at(crown, np.zeros(22)), HELM.at(front, np.zeros(13))
    teeth = 0.72 + 0.42 * np.mod(np.arange(22) / 4.2, 1)
    tall = np.concatenate([np.interp(crown, (0.03, 0.3, 0.7, 0.97), (4.6, 6.4, 4.8, 1.6)) * teeth, np.interp(front, (84.5, 90, 98, 106, 112.6),
            (1.2, 2.8, 3.6, 4.0, 4.4))])
    broad = np.concatenate([np.full(22, 1.5), np.interp(front, (84.5, 92, 104, 112.6), (0.7, 1.0, 1.35, 1.5))])
    blade(geo, np.concatenate([top[0], down[0]]), np.concatenate([top[1], down[1]]), tall, broad)
    strap(geo, HOOD, [(v, 0.0) for v in crown[::3]], 4.4, 1.7, SECONDARY, 0.6, base=-1.2, rivet=0.36, spacing=3.4, step=2.4)
    strap(geo, HELM, [(y, 0.0) for y in np.linspace(114.5, 105.0, 5)], 4.0, 3.2, SECONDARY, 0.6, base=-1.2, rivet=0.36, spacing=3.0, step=2.4)
    plate(geo, HOOD, [(0.0, -0.98), (0.0, 0.98), (0.30, 0.98), (0.30, -0.98)], [(0, -3.4, 0), (0, -1.0, 0)], RUBBER, da=0.15, db=0.2)

    across = np.linspace(0.035, 1.06, 9)
    for s in (1, -1):
        # The dark behind the slit, and in it a line of light that swells towards the temples
        dark = [(brow(q) + 2.4, s * q) for q in across] + [(lid(q) - 2.4, s * q) for q in across[::-1]]
        plate(geo, HELM, dark, [(0, -6.0, 0), (0, -3.4, 0)], RUBBER, da=2, db=0.13)
        q = np.linspace(0.13, 1.0, 34)
        half = 0.15 + 0.52 * q**1.4 * (0.75 + 0.5 * finekit.ripple(34, 4, 5)) * np.clip((1.02 - q) / 0.10, 0.1, 1)
        shine = (0.26 + 0.80 * q**2.0) * (0.55 + 0.45 * finekit.ripple(34, 6, 11 if s > 0 else 12))
        middle = lid(q) * 0.62 + brow(q) * 0.38 - 0.15
        isle, rows = Geo.new_isle(), []
        for off, high, k in ((-1.0, -0.9, 0.35), (-0.4, -0.3, 1.0), (0.4, -0.3, 1.0), (1.0, -0.9, 0.35)):
            p, n = HELM.at(middle + half * off, s * q)
            start = len(geo.v)
            rows.append(geo.verts(p + unit(n * (1, 0, 1)) * high))
            geo.emit[start:] = list(shine * k)
        for a, b in zip(rows, rows[1:]):
            geo.strip(a, b, LAMP, isle, closed=False)
        for a in (rows[0], rows[-1]):
            geo.face((a[0], a[-1], rows[1][-1], rows[1][0]), HIDDEN, isle)
        # Brow: two slabs that meet over the keel, drawn out over the temples, their lower edge burnt blue
        hood_plate = [(brow(q), s * q) for q in across] + [(118.0, s * 1.26), (120.6, s * 1.17), (118.8, s * 0.8), (116.4, s * 0.4), (114.8, s * 0.035)]
        casting(geo, HELM, hood_plate, 3.1, SECONDARY, 0.62, edge=0.55, border=1.2, sink=0.5, dome=0.5, base=-4.0, rim=HOT, da=2.6, db=0.2, corners=0)
        strap(geo, HELM, [(brow(q) + 0.75, s * q) for q in np.linspace(0.05, 1.12, 15)], 1.5, 3.9, BARE, 0.35, base=2.0, step=1.5)
        strap(geo, HELM, [(109.8 + 8.6 * q, s * q) for q in np.linspace(0.16, 1.02, 9)], 1.1, 3.4, HOT, 0.35, base=2.0, step=2.4)
        for q, y in ((0.30, 109.8), (0.56, 112.6), (0.82, 115.4)):
            stud(geo, HELM.frame(y, s * q, 2.9), 0.62, BARE, True)
        # Cheekbone under the slit, with slots beside the keel; mandible that closes in over the grate
        bone = [(lid(q), s * q) for q in across] + [(104.6, s * 1.10), (99.8, s * 0.66), (100.2, s * 0.52), (99.2, s * 0.28), (98.0, s * 0.035)]
        casting(geo, HELM, bone, 0.9, SECONDARY, 0.5, rim=HOT, edge=0.4, border=0.7, sink=0.3, dome=0.5, base=-3.0, da=2.4, db=0.2, corners=0)
        for k in range(3):
            q = 0.17 + 0.115 * k
            plate(geo, HELM, [(98.9 + 5.2 * q, s * q), (98.9 + 5.2 * q, s * (q + 0.045)), (100.8 + 6.0 * q, s * (q + 0.075)),
                    (100.8 + 6.0 * q, s * (q + 0.03))],
                  [(0, 0.1, 0), (0, 1.05, 0.8), (0.14, 1.15, 0.9), (0.2, 0.75, 0)], SECONDARY, fill_code=RUBBER)
        guard = [(101.0, 0.56), (104.4, 1.06), (103.4, 1.16), (96.6, 1.12), (89.6, 0.98), (83.8, 0.62), (82.6, 0.30), (86.8, 0.36), (93.0, 0.47)]
        casting(geo, HELM, [(y, s * q) for y, q in guard], 3.0, SECONDARY, 0.55, radius=0.9, edge=0.6, border=0.9, sink=0.45, dome=0.7, base=-3.0,
                da=3.2, db=0.2)
        strap(geo, HELM, [(100.0, s * 0.60), (93.5, s * 0.55), (87.5, s * 0.46), (84.2, s * 0.42)], 1.3, 4.1, BARE, 0.35, base=2.0, step=2.6)
        studs(geo, HELM, [(y, s * q) for y, q in guard], 1.1, 3.0, 3.0, 0.4, edges=(3, 4))
        over = [(102.6, 0.80), (103.8, 1.18), (97.0, 1.16), (92.4, 0.90), (95.4, 0.74)]
        casting(geo, HELM, [(y, s * q) for y, q in over], 4.3, PRIMARY, 0.42, radius=1.2, edge=0.5, border=0.9, sink=0.4, dome=0.6, base=0.5, da=3,
                db=0.2, rivet=0.36, spacing=2.8, edges=(1, 2))
        # Sides: slanted gills over the fire, then plates back to the ear
        for k in range(4):
            y = 99.2 - 2.5 * k
            t = np.linspace(66 + 1.5 * k, 92 - 1.0 * k, 6)
            line = y + 0.085 * (t - 66)
            plate(geo, FACE, [(line[0] - 0.55, s * t[0]), (line[-1] - 0.55, s * t[-1]), (line[-1] + 0.35, s * t[-1]), (line[0] + 0.35, s * t[0])],
                  [(0, -1.5, 0), (0, -0.4, 0)], RUBBER, fill_code=STRIP, emit=0.3 + 0.2 * (k % 2), db=8)
            strap(geo, FACE, list(zip(line + 1.05, s * t)), 1.5, 1.5 + 0.2 * (k % 2), HOT, 0.35 + 0.1 * (k % 3), base=-1.2)
        t0, t1 = sorted((s * 95, s * 116))
        casting(geo, FACE, [(90, t0), (90, t1), (103.5, t1), (103.5, t0)], 1.5, PRIMARY, 0.45, radius=1.6, border=1.0, dome=0.5, da=4, db=9,
                rivet=0.32, spacing=2.6)
        t0, t1 = sorted((s * 64, s * 112))
        casting(geo, FACE, [(103.9, t0), (103.9, t1), (110.6, t1), (110.6, t0)], 1.1, SECONDARY, 0.6, radius=1.4, border=0.8, dome=0.4, da=3, db=8,
                rivet=0.3, spacing=2.8)
        strap(geo, FACE, [(103.4, s * 93), (96, s * 91), (89.2, s * 88)], 1.9, 2.0, SECONDARY, 0.6, base=-1.4, rivet=0.34, spacing=2.4)
        # Ear: the joint of the jaw, with the rams that shut it
        drum(geo, look((s * 19, 104, 0), (s, 0, 0)), 6.5, 2.8, 16, SECONDARY, BARE, HOT, 6, light=STRIP, back=False)
        ram(geo, (s * 20.0, 101, 4.5), (s * 12.6, 86.6, 17), 1.25)
        ram(geo, (s * 18.0, 99, 2.0), (s * 9.6, 84.6, 14), 0.95)
        for k in range(3):  # horns: stacks of the fire in the head. The large pair reaches forward
            if k == 0:
                path, r = [vec(s * x, y, z) for x, y, z in ((12, 114, 2.5), (22.0, 118.5, 3.0), (31.0, 125.0, 5.5), (34.0, 133.0, 10.0),
                        (30.0, 140.5, 16.0))], 3.9
            else:
                foot = vec(s * (12 + k * 3.4), 117 - k * 3.5, -5 - k * 2)
                tip = foot + (s * (6 + 3 * k), 21 - 5 * k, -11)
                path, r = [foot, foot * 0.62 + tip * 0.38 + (s * (2.4 + k), 0.5, 0.5), foot * 0.25 + tip * 0.75 + (s * (1.6 + k * 0.7), 0.2, 0),
                        tip], 2.7 - 0.25 * k
            section = [(0, r * 1.25), (0.05, r * 1.25), (0.055, r), (0.2, r * 0.96), (0.205, r * 1.14), (0.225, r * 1.16), (0.245, r * 1.14),
                    (0.25, r * 0.94), (0.44, r * 0.88), (0.445, r * 1.05), (0.47, r * 1.07), (0.49, r * 1.05), (0.495, r * 0.86),
                       (0.70, r * 0.78), (0.705, r * 0.94), (0.72, r * 0.96), (0.745, r * 0.94), (0.75, r * 0.74), (0.92, r * 0.66), (0.93, r * 0.86),
                       (0.985, r * 0.92), (1.0, r * 0.86), (1.0, r * 0.68), (0.95, r * 0.58)]
            paint = [SECONDARY] * 7 + [HOT] + [SECONDARY] * 4 + [HOT] + [SECONDARY] * 4 + [HOT] * 6
            bent(geo, path, section, 12, codes=paint, wear=[0.8 if r1 > r * 1.02 or i > 18 else 0.1 for i, (_, r1) in enumerate(section)],
                    tone=0.4 + 0.1 * k, cap=(True, False))
            end, _ = spline(path, [0.93, 0.95])
            lathe(geo, [(0, r * 0.62), (0.05, r * 0.4), (0.1, 0)], look(end[0], end[1] - end[0]), 12, ENGINE, emit=[0.25, 0.5, 0.7], cap=(False, False))
        # Flak guns at the temples: recoil sleeve, slotted brake, a belt that feeds them
        gun = look((s * 23.2, 106.6, 6), (-s * 0.02, 0.0, 1))
        block(geo, (5.6, 7.4, 12.5), move(s * 22.0, 106.2, -0.8), 1.4, SECONDARY, 0.55, panel=0.3)
        block(geo, (3.0, 4.4, 6.5), move(s * 25.0, 106.8, -2.4), 0.9, PRIMARY, 0.4, panel=0.25)
        lathe(geo, [(-3, 2.9), (-0.5, 2.9), (0, 2.6), (4, 2.5), (4.3, 2.75), (5.2, 2.75), (5.4, 2.2), (5.5, 1.75), (9.2, 1.5), (9.3, 1.8),
                (10.0, 1.8), (10.1, 1.42), (11.4, 1.4), (11.6, 2.0), (12.4, 2.12), (12.5, 1.6), (12.9, 1.6), (13.0, 2.12), (13.8, 2.12),
                    (13.9, 1.6), (14.3, 1.6), (14.4, 2.12), (15.0, 2.05), (15.2, 1.8), (15.2, 1.2), (12, 1.0)], gun, 16,
              codes=[SECONDARY, BARE, SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, SECONDARY, BARE, HOT, HOT, RUBBER,
              RUBBER, HOT, HOT, RUBBER, RUBBER, HOT, HOT, HOT, BARE, RUBBER],
              wear=[0, 0.8, 0.8, 0.2, 0.9, 0.9, 0, 0, 0.3, 0.9, 0.9, 0, 0.3, 0.9, 0.9, 0, 0, 0.9, 0.9, 0, 0, 0.9, 0.9, 1, 1, 0], cap=(False, True))  # fmt: skip
        pipe(geo, [(s * 23.2, 109.4, 2.5), (s * 23.2, 109.2, 12)], 0.55, 8, BARE)
        belt = spline([(s * 25.2, 104.6, -4), (s * 26.8, 100.8, -5), (s * 24.5, 97.0, -7), (s * 18, 97, -8)], np.linspace(0, 1, 12))[0]
        for p, q in zip(belt, belt[1:]):
            box(geo, (2.6, 0.9, float(np.linalg.norm(q - p)) * 0.8), look((p + q) / 2, q - p, (s, 0.3, 0)), 0.2, HOT)
        # Hoses from the back of the skull into the collar
        for k in range(3):
            a = 0.55 + 0.5 * k
            root = vec(s * math.sin(a) * 13, 104 - 3 * k, 2 - math.cos(a) * 15)
            bent(geo, [root, root + (s * 3.0, -3.5, -3.5), root * (0.9, 0, 0.8) + (0, 93 - k, 0), root * (0.72, 0, 0.6) + (0, 84.5, 0)],
                    [(0, 1.5), (0.06, 1.5), (0.07, 1.0), (1, 1.0)], 9, RUBBER, codes=[SECONDARY, SECONDARY, (RUBBER, MACHINERY, HOT)[k]])

    # Grate: a tall shield of bars that run together at the chin, the fire deep behind it and burning low
    shape = [(98.4, 0.0), (100.6, 0.54), (93.0, 0.45), (86.4, 0.34), (83.6, 0.22), (83.4, 0.0)]
    ring = np.array(shape + [(y, -q) for y, q in shape[-2:0:-1]])
    ring = np.concatenate([a + (b - a) * np.linspace(0, 1, 5)[:-1, None] for a, b in zip(ring, np.roll(ring, -1, 0))])
    mouth = HELM.points(ring[:, 0], ring[:, 1])
    isle = Geo.new_isle()
    rows = [geo.verts(mouth + (0, 0, z), wear) for z, wear in ((-0.6, 0.6), (-2.2, 0.2), (-7.4, 0))]
    geo.strip(rows[0], rows[1], HOT, isle, 0.3)
    geo.strip(rows[1], rows[2], RUBBER, isle)
    geo.face(rows[0], HIDDEN, isle)
    geo.face(rows[2], HIDDEN, isle)
    fire = Sheet(lambda y, q: helm(y, q) - np.array([0, 0, 7.0]), (0, 0, 1), (0.05, 0.004))
    start = len(geo.v)
    plate(geo, fire, [tuple(p) for p in ring], [(0, -1.0, 0), (0, 0.0, 0)], RUBBER, da=1.5, db=0.08, emit=0.5, fill_code=ENGINE)
    for i in range(start, len(geo.v)):
        if geo.emit[i]:
            x, y, _ = geo.v[i]
            low = float(np.clip((99.5 - y) / 11, 0, 1))
            geo.emit[i] = float(np.clip(0.06 + 0.80 * low**1.2 * (0.74 + 0.42 * math.sin(x * 1.1 + 1) * math.sin(y * 0.8)), 0.05, 0.85))
    for k in range(14):  # coals, heaped at the bottom
        q, y = float(dice.uniform(-0.3, 0.3)), float(dice.uniform(84.2, 90.5))
        p, n = (x[0] for x in HELM.at(y, q))
        clot(geo, look(p - (0, 0, float(dice.uniform(4.5, 6.6))), n), dice.uniform(0.7, 1.5, 3), dice, 0.9)
    for s in (1, -1):
        for f, w in ((0.31, 0.38), (0.59, 0.42), (0.86, 0.38)):  # bars like blades, set on edge
            y = np.linspace(100.9 - 1.6 * (1 - f), 83.8, 9)
            q = s * f * np.interp(y, (83.6, 86.4, 93.0, 100.6), (0.24, 0.34, 0.45, 0.54))
            p, n = HELM.at(y, q)
            blade(geo, p - (0, 0, 1.6), np.tile(vec(0, 0, 1), (9, 1)), np.interp(y, (84, 88, 96, 101), (1.8, 2.4, 2.8, 2.2)), np.interp(y, (84, 101),
                    (0.24, w)), HOT)
    # Jaw: the bucket of a digger, with hooked teeth that differ, and one that has snapped
    for q0, q1, code in ((-1.05, -0.36, SECONDARY), (-0.36, 0.36, PRIMARY), (0.36, 1.05, SECONDARY)):
        casting(geo, JAW, [(0.16, q0), (0.16, q1), (0.98, q1), (0.98, q0)], 1.1, code, 0.45, radius=1.4, edge=0.4, border=1.0, sink=0.35, dome=0.5, base=-2.2,
                da=0.25, db=0.17, gap=0.16, rivet=0.34, spacing=2.6)  # fmt: skip
    strap(geo, JAW, [(0.09, q) for q in np.linspace(-1.08, 1.08, 21)], 2.5, 2.2, BARE, 0.45, base=-2.4, step=2.0)
    for q, long, r, lean in ((-0.98, 9.2, 1.9, 0.5), (-0.62, 11.4, 2.3, 1.0), (-0.27, 5.6, 1.6, 0.4), (0.24, 6.8, 1.8, 0.5), (0.58, 0.0, 2.2, 0.2),
            (0.94, 11.0, 2.1, 0.9)):
        p, n = (x[0] for x in JAW.at(0.05, q))
        n = unit(n + (0, 0, 0.8))
        inward = vec(-np.sign(q), 0, 0)
        if long:  # one is lost: only its shoe is left
            over, out = (x[0] for x in HELM.at(87.5 + long, q * (1 - 0.22 * lean)))
            tip = over + unit(out + (0, 0, 0.8)) * (4.2 if abs(q) > 0.5 else 2.6)
            root = p + n * 1.2 - (0, 2.0, 0)
            belly = root * 0.45 + tip * 0.55 + unit(out + (0, 0, 0.8)) * 1.3 - inward * (0.8 + 1.5 * lean)
            path = [root, root * 0.75 + belly * 0.25 + n * 0.8, belly, tip]
            bent(geo, path, [(0, r * 1.25), (0.2, r * 1.22), (0.22, r * 1.05), (0.42, r * 1.02), (0.66, r * 0.80), (0.86, r * 0.45), (0.97, r * 0.14),
                    (1, r * 0.03)], 12,
                 codes=[SECONDARY, SECONDARY, HOT, BARE, BARE, BARE, BARE], wear=[0.3, 0.9, 0.1, 0.3, 0.5, 0.8, 1, 1], tone=0.4, squash=0.6,
                 up=(0, 0, 1), turn=9)
        shoe = look(p + n * 1.0 + (0, -1.8, 0), UP, n)
        prism(geo, [(-2.0, -r * 1.25), (1.7, -r * 1.15), (2.5, -r * 0.7), (2.5, r * 0.7), (1.7, r * 1.15), (-2.0, r * 1.25)], 2.6, shoe, 0.35,
                SECONDARY, tone=0.6)
        stud(geo, shoe @ move(0, 1.3, -0.4), 0.6, BARE, True)
    for q, long, w in ((-0.13, 0.62, 0.9), (0.09, 0.34, 0.6), (0.42, 0.8, 1.0)):  # it dribbles
        seam_light(geo, JAW, [(0.02 + long * f, q + 0.04 * math.sin(f * 5 + q * 20)) for f in np.linspace(0, 1, 7)], w, 0.6, lift=1.6, code=ENGINE)
    for k in range(12):
        q = float(dice.uniform(-0.8, 0.8))
        p, n = (x[0] for x in JAW.at(float(dice.uniform(0.0, 0.15)), q))
        drip(geo, p + n * 2.0, float(dice.uniform(3, 8.5)), float(dice.uniform(0.5, 0.95)), dice, (0, -1, -0.12), heat=float(dice.uniform(0.2, 0.7)))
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
    dice = np.random.default_rng(31 + s)

    def way(points):
        return [(y, s * x) for y, x in points]

    outline = way([(7, 12), (8, 36), (22, 52), (58, 54), (72, 45), (73, 16), (66, 3.4), (15, 3.4)])
    crust(geo, shape, outline, 16, dice, thick=2.4, bed=-5.5, gap=0.42, bevel=0.6, emit=0.6, step=12, rough=0.35, rim=0.8, codes=(HORN, HORN, SHELL, PRIMARY))
    # A forged border holds the pieces: bars along the edges, with bolts as big as a man
    ring = [np.array(p) for p in outline]
    for i, p in enumerate(ring):
        q = ring[(i + 1) % len(ring)]
        d = (q - p) / np.linalg.norm(q - p)
        n = np.array([-d[1], d[0]])
        n = n if np.dot(n, np.array([40, s * 27]) - (p + q) / 2) > 0 else -n
        casting(geo, shape, [tuple(p), tuple(q), tuple(q + n * 3.4 - d * 1.7), tuple(p + n * 3.4 + d * 1.7)], 3.4, SECONDARY,
                float(dice.uniform(0.3, 0.7)), radius=0.5, edge=0.6, border=0.0, dome=0.3, base=-5.0, da=6, db=6)
        long = float(np.linalg.norm(q - p))
        count = max(1, int(long / 9))
        for k in range(count):
            at = p + (q - p) * (k + 0.5) / count + n * 1.6
            m = shape.frame(at[0], at[1], 3.4)
            lathe(geo, [(-0.2, 1.35), (0.25, 1.3), (0.3, 1.05)], m @ rotate("x", -90), 14, SECONDARY, wear=[0, 0.9, 0.4], cap=(False, True))
            stud(geo, m @ move(0, 0.3, 0), 0.92, BARE, True, 0.75)
        # Corner shoe, welded over the joint
        m = shape.frame(p[0], p[1], 3.2)
        lathe(geo, [(-3.5, 2.9), (0.3, 2.8), (0.8, 2.4), (0.9, 1.4), (1.5, 1.2), (1.6, 0)], m @ rotate("x", -90), 14, codes=[SECONDARY, BARE,
                SECONDARY, BARE, BARE], wear=[0, 0.6, 0.9, 0.3, 0.9, 0.6], cap=(False, False), tone=0.55)
    # One brace across, bent over the crust, in two halves that a turnbuckle joins
    a, b = way([(20, 8), (62, 44)])
    line = [(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for f in np.linspace(0, 1, 13)]
    strap(geo, shape, line, 6.4, 4.4, SECONDARY, 0.65, base=0, rivet=0.5, spacing=5.2, step=5)
    strap(geo, shape, line, 2.6, 5.6, HOT, 0.4, base=3.6, step=5)
    for f in (0.40, 0.60):
        block(geo, (8.4, 3.4, 4.2), shape.frame(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 4.8) @ rotate("y", -s * 40.6 if s > 0 else 40.6),
                1.0, SECONDARY, 0.5, panel=0.5)
    for f in (0.0, 1.0):
        m = shape.frame(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 3.4)
        lathe(geo, [(-3, 4.4), (0.4, 4.2), (0.9, 3.7), (1.1, 2.0), (2.0, 1.7), (2.2, 0)], m @ rotate("x", -90), 18, codes=[SECONDARY, BARE, SECONDARY,
                BARE, BARE], wear=[0, 0.7, 0.9, 0.3, 0.9, 0.5], cap=(False, False))
        for k in range(7):
            stud(geo, m @ rotate("y", 51.4 * k) @ move(3.1, 0.9, 0), 0.42, BARE, True)
    # Half of the lock between the two plates: knuckles that lie one above the other
    for k in range(4):
        y = 21 + 13 * k + (3.2 if s > 0 else -3.2)
        z = float(shape.points(np.array([y]), np.array([s * 3.0]))[0][2])
        block(geo, (6.4, 4.4, 5.0), matrix(vec(s * 3.2, y, z + 2.0), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)), 1.6, SECONDARY, 0.6, panel=0.4)
        lathe(geo, [(-2.6, 0.9), (2.6, 0.9)], look((s * 1.0, y, z + 3.4), UP, (0, 0, 1)), 10, BARE)
    for _ in range(9):  # slag that welled up through the cracks and stayed
        y, x = float(dice.uniform(12, 68)), s * float(dice.uniform(9, 48))
        m = shape.frame(y, x, 1.5)
        for k in range(int(dice.integers(2, 5))):
            clot(geo, m @ move(*dice.normal(0, 1.5, 3) * (1, 0.2, 1)), dice.uniform(0.7, 1.7, 3) * (1, 0.6, 1), dice, 0.8)
    model.point(f"smoke_{name}", (s * 28, 44, 48), (0, 0.5, 1), 6)


def shoulder_plate(name, s):
    geo = model.part(name)
    dice = np.random.default_rng(70 + s)

    def at(z, b):
        t = np.radians(b)
        k = 1 - 0.20 * (np.abs(z - 4) / 30) ** 2.2
        return np.stack([s * (72 + 25 * np.cos(t) * k), 62 + 31 * np.sin(t) * k, z], -1)

    shape = Sheet(at, lambda p: p - np.stack([np.full(len(p), s * 72.0), np.full(len(p), 60.0), p[:, 2]], -1), (0.05, 0.1))
    for z0, z1, b0, b1, seeds in ((-24, 3.0, 8, 148, 9), (5.0, 33, 4, 150, 9)):
        crust(geo, shape, [(z0, b0 + 8), (z0, b1 - 10), (z0 + 5, b1), (z1 - 5, b1), (z1, b1 - 10), (z1, b0 + 8), (z1 - 5, b0), (z0 + 5, b0)], seeds,
                dice, thick=2.2, bed=-4.5, gap=0.42,
              bevel=0.6, emit=0.55, step=14, rough=0.35, rim=0.8, codes=(HORN, HORN, SHELL, PRIMARY))  # fmt: skip
    # Spine of the plate, forged in links, and horns on it
    ridge = [at(np.array([z]), np.array([86.0]))[0] for z in (-26, -12, 4, 20, 35)]
    for p, q in zip(ridge, ridge[1:]):
        loft, long = limb(p, q, [(0, 3.9, 3.0, 2, 1.2), (0.2, 3.3, 3.6, 2, 1.3), (0.8, 3.3, 3.6, 2, 1.3), (1, 3.9, 3.0, 2, 1.2)], up=(0, 1, 0))
        member(geo, loft, SECONDARY, 0.55, 0.5)
        for f in (0.12, 0.88):
            strap(geo, loft, [(long * f, x) for x in np.linspace(5.4, 9.6, 8)], 1.7, 0.7, BARE, base=-0.5, step=1.8)
        studs(geo, loft, [(long * 0.2, 6.9), (long * 0.2, 8.1), (long * 0.8, 8.1), (long * 0.8, 6.9)], 0.9, 3.6, 0, 0.5, edges=(1, 3))
    for z, h in ((-19, 9), (-4, 13), (12, 15), (27, 10)):
        p = at(np.array([float(z)]), np.array([80.0]))[0]
        tip = p + (s * h * 0.35, h, -2)
        r = 2.1 + 0.09 * h
        bent(geo, [p - (0, 1.5, 0), p + (s * h * 0.02, h * 0.45, 0.6), p + (s * h * 0.15, h * 0.78, 0.2), tip], [(0, r * 1.5), (0.12, r * 1.45),
                (0.14, r * 1.12), (0.22, r * 1.1), (0.24, r * 1.26), (0.32, r * 1.22), (0.34, r), (0.55, r * 0.72), (0.8, r * 0.36), (0.94, r * 0.12),
                (1, r * 0.03)], 14,
             codes=[SECONDARY, BARE, SECONDARY, SECONDARY, BARE, SECONDARY, HOT, HOT, BARE, BARE], wear=[0, 0.8, 0.2, 0.2, 0.9, 0.9, 0.1, 0.1, 0.4, 1,
             1], tone=0.3, turn=9)  # fmt: skip
        for k in range(8):
            t = 2 * math.pi * k / 8
            stud(geo, look(p + (0, 1.1, 0), UP, (0, 0, 1)) @ move(math.cos(t) * r * 1.28, math.sin(t) * r * 1.28, 0) @ rotate("x", 90), 0.36, BARE, True)
    for z0, z1 in ((-26.4, -22.6), (32.6, 36.4)):  # rolled rims
        strap(geo, shape, [((z0 + z1) / 2, b) for b in np.linspace(5, 147, 20)], 3.8, 2.9, SECONDARY, 0.5, base=-4, rivet=0.55, spacing=6.0, step=4.5)
    for b in (5, 148):
        strap(geo, shape, [(z, b) for z in np.linspace(-24.5, 34.5, 8)], 2.6, 2.4, SECONDARY, 0.6, base=-4, rivet=0.5, spacing=6.5, step=7)
    for z in (-10.5, 19):  # hoops of iron over the crust
        strap(geo, shape, [(z, b) for b in np.linspace(9, 78, 10)], 2.4, 3.1, SECONDARY, 0.4, base=1.0, rivet=0.45, spacing=5.6, step=4)
    # Walls that close the arch in front and behind, stepped like the inside of a vault
    for z, d in ((-25.5, -1), (35.0, 1)):
        face = Plane(matrix(vec(0, 0, z), vec(d, 0, 0), vec(0, 0, d), vec(0, 1, 0)))
        for b0 in np.arange(12, 140, 26.0):
            wedge = []
            for t, k in ((b0, 1.0), (b0 + 8.2, 1.0), (b0 + 16.3, 1.0), (b0 + 24.5, 1.0), (b0 + 24.5, 0.70), (b0 + 12.2, 0.70), (b0, 0.70)):
                p = vec(s * 72, 60, z) + (at(np.array([float(z)]), np.array([t]))[0] - (s * 72, 60, z)) * k
                wedge.append((p[1], p[0] * d))
            key = int(b0) % 4 == 0
            casting(geo, face, wedge, 1.4 if key else 0.8, (SECONDARY, HOT)[key], float(dice.uniform(0.3, 0.7)), radius=0.9, edge=0.45, border=0.7,
                    sink=0.3, dome=0, base=-3.5, gap=0.3, rivet=0.36, spacing=3.6, edges=(0, 1))
    for k in range(7):  # drips that froze on the lower edge
        z = -20 + 8.2 * k + float(dice.uniform(-2, 2))
        drip(geo, at(np.array([z]), np.array([4.0]))[0] + (0, -1.0, 0), float(dice.uniform(3, 7)), 0.8, dice, heat=0.5)
    model.pivot(name, (73.863 if s > 0 else -74.188, 85.49, 4.929))  # drips and rims must not move it
    model.point(f"smoke_{name}", (s * 76, 92, 4), (0, 1, 0), 6)


# --- arms -----------------------------------------------------------------------------------


def arm(geo, s, wrist):
    """Shoulder drum, upper arm, elbow and forearm, rams and cables."""
    shoulder, elbow, wrist = vec(s * 72, 57, 4), vec(s * 101, 20, 22), vec(*wrist)
    drum(geo, look(shoulder, (s, 0, 0)), 19, 17, 18, SECONDARY, BARE, HOT, 8, light=STRIP, back=False)
    gear(geo, look(shoulder + (s * 10, 0, 0), (s, 0, 0)), 21, 5, 26, HOT, tone=0.35)
    upper, long = limb(shoulder + (s * 6, -10, 3), elbow, [(0, 10, 11, 11, 4), (0.45, 12.5, 13, 13, 4.5), (1, 9, 10, 10, 3.5)])
    cast(geo, upper, [1, long * 0.36, long * 0.70, long - 1], iron(0.4), rng, gap=0.45, height=1.4, bevel=0.45, inset=1.2, rivet=0.45)
    ember(geo, upper, long * 0.36, 1.3, 0.3, 0.6)
    drum(geo, look(elbow, (s, 0, 0.2)), 13, 13, 16, SECONDARY, BARE, HOT, 8, light=STRIP)
    lower, long = limb(elbow, wrist, [(0, 9, 9, 10, 3.5), (0.35, 13.5, 14, 13, 5), (0.8, 12, 12.5, 11.5, 4.5), (1, 9, 9, 9, 3.5)])
    cast(geo, lower, [2, long * 0.34, long * 0.62, long - 1], iron(0.4), rng, gap=0.45, height=1.6, bevel=0.5, inset=1.3, rivet=0.45)
    for k in (0.34, 0.62):
        ember(geo, lower, long * k, 1.3, 0.3, 0.6)
    hoop(geo, lower.m, 11.4, long - 1.5, 0.9, 1.3, 20, 0.8)
    for z, b in ((0.18, 7.5), (0.48, 7.5)):  # bands with a buckle over the forearm
        strap(geo, lower, [(long * z, x) for x in np.linspace(b - 2.4, b + 2.4, 18)], 2.6, 2.5, SECONDARY, 0.6, base=1.0, rivet=0.4, spacing=4.4)
        block(geo, (5.4, 2.0, 4.6), lower.frame(long * z, b, 2.8), 0.9, SECONDARY, 0.45, panel=0.4)
    ram(geo, shoulder + (s * 4, -20, 14), elbow + (-s * 4, -6, 16), 2.6)
    ram(geo, shoulder + (s * 14, 0, -14), elbow + (s * 6, 6, -12), 2.4)
    ram(geo, elbow + (-s * 12, -10, 2), wrist + (-s * 9, -6, -8), 2.2)
    ram(geo, elbow + (s * 13, -8, 0), wrist + (s * 10, -4, -7), 1.7)
    for k in range(4):
        line = [shoulder + (s * (2 + 3 * k), 14, -12), elbow + (s * (12 + k * 2), 22, -14), elbow + (s * (14 - k), 4, -8),
                elbow * 0.4 + wrist * 0.6 + (s * (9 + k), 11, 0)]
        bent(geo, line, [(0, 1.7), (0.05, 1.7), (0.055, 1.0), (0.945, 1.0), (0.95, 1.7), (1, 1.7)], 9, codes=[SECONDARY, SECONDARY,
                (RUBBER, MACHINERY, HOT, RUBBER)[k], SECONDARY, SECONDARY], wear=[0.3, 0.9, 0.1, 0.1, 0.9, 0.3])
    for f in (0.3, 0.55):  # combs that keep the cables apart
        rows = [spline([shoulder + (s * (2 + 3 * k), 14, -12), elbow + (s * (12 + k * 2), 22, -14), elbow + (s * (14 - k), 4, -8),
                elbow * 0.4 + wrist * 0.6 + (s * (9 + k), 11, 0)], [f])[0][0] for k in range(4)]
        way = rows[3] - rows[0]
        block(geo, (2.4, 3.2, float(np.linalg.norm(way)) + 3.4), look((rows[0] + rows[3]) / 2, way, (0, 0.3, -1)), 0.8, SECONDARY, 0.5)
    windows(geo, lower, [(z, f) for z in np.arange(6, long - 4, 4) for f in (1.5 if s > 0 else 5.5,)], rng, 1.1, 0.6, 2.0)


def hammer():
    geo = model.part("arm_r")
    wrist = vec(110, -6, 54)
    arm(geo, 1, wrist)
    # What is left when the hammer tears off: a coupling with sheared bolts, stumps of the leads, heat behind
    stump = look(wrist, wrist - (101, 20, 22), (0, 0, 1))
    lathe(geo, [(-2, 9.6), (-0.4, 9.4), (0.2, 8.8), (0.9, 8.6), (1.2, 8.0), (1.0, 7.0), (0.2, 6.6), (-0.2, 5.6), (0.9, 5.2), (1.6, 4.6), (1.5, 3.4),
            (-0.6, 3.0), (-1.0, 0)], stump, 26,
          codes=[SECONDARY, SECONDARY, SECONDARY, BARE, SECONDARY, RUBBER, STRIP, SECONDARY, BARE, SECONDARY, HOT, MACHINERY],
          wear=[0, 0.3, 0.7, 0.9, 1, 0.8, 0, 0, 0.8, 1, 0.9, 0.3, 0], emit=[0, 0, 0, 0, 0, 0, 0.35, 0.35, 0, 0, 0, 0, 0], cap=(False, False), tone=0.5)
    for k in range(10):
        stud(geo, stump @ rotate("z", 36 * k) @ move(7.8, 0, 1.0) @ rotate("x", 90), 0.8, BARE, True, 0.4 + 0.5 * (k % 3))
    for k in range(6):
        turned = stump @ rotate("z", 60 * k + 20)
        far = 2.4 + 1.6 * math.sin(k * 2.3) ** 2
        bent(geo, [(turned @ vec(*v, 1))[:3] for v in ((2.0, 0, -1), (2.3, 0.2, far * 0.6), (2.9, 0.7, far))], [(0, 0.7), (0.7, 0.68), (0.72, 0.42),
                (1, 0.3)], 8,
             codes=[(RUBBER, HOT)[k % 2], BARE, ACCENT], tone=0.4)
    model.pivot("arm_r", (72, 57, 4))
    geo = model.part("hammer")
    dice = np.random.default_rng(12)
    middle, d = vec(112, -18, 74), unit(vec(0.02, -0.30, 0.95))
    m = look(middle, d)
    at = lambda t, r, z: (m @ vec(math.cos(t) * r, math.sin(t) * r, z, 1))[:3]  # noqa: E731
    # Yoke, then a core with windings between heavy flanges, then the head
    lathe(geo, [(-25, 7), (-24.4, 9.4), (-23.5, 10.2), (-20, 10.4), (-19.6, 11.6), (-18, 11.6), (-17.6, 10.6), (-16.4, 12.6), (-15.6, 19.6),
            (-15, 21), (-14.4, 21.8), (-11.4, 22), (-10.6, 21.4), (-10.2, 20), (-10, 15.5), (12, 15.5), (12.2, 20.4), (12.8, 22.4),
                (13.6, 23.2), (17.4, 23.5), (18.2, 22.9), (18.6, 21.8), (19.6, 21.5)], m, 34,
          codes=[SECONDARY, BARE, SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, SECONDARY, HOT, BARE, SECONDARY, BARE, SECONDARY, SECONDARY,
          MACHINERY, SECONDARY, SECONDARY, BARE, SECONDARY, BARE, SECONDARY, HOT],
          wear=[0, 0.3, 0.8, 0.2, 0.9, 0.9, 0.2, 0, 0.3, 0.8, 0.9, 0.9, 0.8, 0.3, 0, 0, 0.3, 0.7, 0.9, 0.9, 0.7, 0.2, 0], cap=(True, False), tone=0.55)  # fmt: skip
    for z, r, count in ((-15.2, 18.6, 20), (12.4, 19.0, 0)):
        for k in range(count):
            t = 2 * math.pi * k / count
            stud(geo, m @ rotate("z", 360 * k / count) @ move(r, 0, z - 0.6) @ rotate("x", -90), 0.95, BARE, True, 0.8)
    # Striking face: a boss of hardened iron with a mushroomed edge, scarred, glowing where it cracked
    lathe(geo, [(18.6, 20.6), (19.2, 21.6), (20.2, 22.2), (21.6, 22.3), (23.0, 21.6), (24.2, 20.2), (25.2, 18.4), (25.8, 16.6), (26.0, 15.0),
            (25.7, 14.0), (24.9, 13.4), (24.6, 0)], m, 36,
          codes=[HOT, HOT, HOT, BARE, BARE, HOT, HOT, BARE, HOT, HOT, HOT], wear=[0, 0.3, 0.8, 0.9, 1, 0.8, 0.5, 0.9, 1, 0.8, 0.2, 0],
          cap=(False, False), tone=0.4)  # fmt: skip
    for k in range(18):  # splinters where the edge has mushroomed
        t = 2 * math.pi * (k + float(dice.uniform(-0.3, 0.3))) / 18
        w = float(dice.uniform(0.9, 2.2))
        wedge = m @ rotate("z", math.degrees(t)) @ move(21.7, 0, 19.7) @ rotate("y", float(dice.uniform(-12, 16)))
        prism(geo, [(-w, -1.6), (w * 0.8, -1.3), (w, 0.2), (w * 0.3, 1.0), (-w * 0.6, 1.2)], 1.5, wedge @ matrix(vec(0, 0, 0), vec(1, 0, 0),
                vec(0, 0, 1), vec(0, -1, 0)), 0.4, (HOT, BARE)[k % 3 == 0], tone=0.35)
    face = Plane(m @ matrix(vec(0, 0, 25.0), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    ring = [(13.0 * math.sin(t), 13.0 * math.cos(t)) for t in np.arange(24) * 2 * math.pi / 24]
    crust(geo, face, ring, 9, dice, thick=1.5, bed=-1.0, gap=0.4, bevel=0.45, emit=0.8, rough=0.4, codes=(SHELL,))
    # Windings: each coil is a bundle of wires in a clamp of iron, light in the gaps
    for i in range(5):
        z = -7.4 + i * 4.2
        rows, wire = [(z - 1.55, 15.4)], 0.72
        for j, (dz, r) in enumerate(((-1.05, 19.9), (-0.36, 20.6), (0.36, 20.6), (1.05, 19.9))):
            rows += [(z + dz + wire * 0.62 * math.cos(x), r + wire * math.sin(x)) for x in np.radians((155, 115, 65, 25))]
        rows.append((z + 1.55, 15.4))
        lathe(geo, rows, m, 26, ACCENT if i % 2 else HOT, wear=[0, *([0.15, 0.6, 0.6, 0.15] * 4), 0], cap=(False, False), tone=0.35 + 0.1 * i)
    for i in range(6):
        z = -9.5 + i * 4.2
        lathe(geo, [(z - 0.5, 16.6), (z, 17.0), (z + 0.5, 16.6)], m, 28, STRIP, emit=[0.2, 0.8, 0.2], cap=(False, False))
    for k in range(8):  # poles that span the coil, each a casting with a shoe at both ends
        turn = m @ rotate("z", 45 * k + 22.5)
        lie = matrix(vec(21.6, 0, 1.0), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1))
        code = SECONDARY if k % 2 else PRIMARY
        prism(geo, [(-13.4, -3.2), (-10.2, -3.2), (-8.4, -2.2), (8.4, -2.2), (10.4, -3.4), (13.4, -3.4), (13.4, 3.4), (10.4, 3.4), (8.4, 2.2),
                (-8.4, 2.2), (-10.2, 3.2), (-13.4, 3.2)], 3.6, turn @ lie, 0.55, code, taper=0.4)
        block(geo, (2.9, 1.2, 13), turn @ lie @ move(0, 2.2, 0), 0.8, HOT, 0.4)
        for z in (-11.8, 11.9):
            for x in (-1.8, 1.8):
                stud(geo, turn @ lie @ move(x, 1.8, z), 0.75, BARE, True, 0.8)
        for z in (-4.2, 0.0, 4.2):  # clamps that press the coils down
            slab(geo, (3.6, 0.9, 0.9), turn @ lie @ move(0, 3.0, z), SECONDARY)
        # Claws that hold the striking face
        prism(geo, [(-1.2, -3.8), (4.6, -2.7), (6.2, -1.6), (6.2, 1.6), (4.6, 2.7), (-1.2, 3.8)], 2.4, turn @ matrix(vec(21.6, 0, 17.4), vec(0, 1, 0),
                unit(vec(1, 0, 0.42)), unit(vec(-0.42, 0, 1))), 0.5, SECONDARY, taper=0.6, tone=0.6)
        stud(geo, turn @ matrix(vec(23.3, 0, 18.4), vec(0, 1, 0), unit(vec(1, 0, 0.42)), unit(vec(-0.42, 0, 1))), 1.1, BARE, True, 0.6)
    for k in range(4):  # leads from the arm to the coil, with their terminals on the rear flange
        t = math.radians(38 + 35 * k)
        bent(geo, [at(t, 10, -23), at(t, 15.5, -23.5), at(t, 19.6, -20), at(t, 18.2, -14.6)], [(0, 1.7), (0.1, 1.7), (0.11, 1.15), (0.82, 1.15),
                (0.83, 1.9), (1, 1.9)], 10, codes=[SECONDARY, SECONDARY, (RUBBER, ACCENT)[k % 2], BARE, BARE], wear=[0.3, 0.9, 0.1, 0.1, 0.9, 0.9])
    for k in range(9):  # slag from the last blow, frozen around the edge
        t = float(dice.uniform(math.pi * 1.05, math.pi * 1.95))
        clot(geo, look(at(t, 21.8, 21.5), at(t, 24, 22.5) - at(t, 21, 21)), dice.uniform(1.0, 2.4, 3) * (1, 1, 0.6), dice, 0.55)
        if k % 2:
            drip(geo, at(t, 22.0, 20.4), float(dice.uniform(4, 9)), float(dice.uniform(0.7, 1.1)), dice, (0, -1, 0.05), heat=0.6)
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
    dice = np.random.default_rng(5)
    # Fork around the bucket
    for x in (-1, 1):
        a, b = wrist + (x * 6, 0, 3), axis + (x * 25.5, 0, 0)
        bend = vec(b[0], a[1] * 0.6 + b[1] * 0.4, a[2] * 0.72 + b[2] * 0.28)
        loft, long = limb(a, bend, [(0, 5, 5.5, 5.5, 2), (0.5, 4.2, 5.0, 5.0, 1.8), (1, 4, 5, 5, 1.6)], up=UP)
        member(geo, loft, SECONDARY, 0.5, 0.6)
        casting(geo, loft, [(2, 6.95), (2, 8.05), (long - 2, 8.05), (long - 2, 6.95)], 0.8, PRIMARY, 0.4, radius=1.4, da=5, db=0.3, rivet=0.45, spacing=4)
        loft, long = limb(bend - (0, 0, 3), b + (0, 0, 2), [(0, 3.6, 5.6, 5.6, 1.5), (0.6, 3.2, 4.4, 4.4, 1.3), (1, 3.2, 4.2, 4.2, 1.2)], up=UP)
        member(geo, loft, PRIMARY, 0.5, 0.6)
        strap(geo, loft, [(long * 0.4, f) for f in np.linspace(4.6, 10.4, 14)], 2.6, 0.9, SECONDARY, base=-0.5, step=1.5)
        drum(geo, look(b, (x, 0, 0)), 6.4, 3.4, 16, SECONDARY, BARE, HOT, 6)
        ram(geo, wrist + (x * 9, -6, 2), b + (0, -8.5, -6), 1.5, 0.55)
    block(geo, (22, 12, 9), move(*(wrist + (0, 0, 1))), 2.6, SECONDARY, panel=0.6)
    geo = model.part("ladle")
    m = look((-112, 0, 72), UP, (0, 0, 1))  # local z is up, 0 at the melt
    lathe(geo, [(-37, 0), (-37, 11), (-36.6, 12.6), (-35, 14.8), (-24.4, 18.3), (-24, 19.8), (-23.4, 20.2), (-20.8, 20.4), (-20.2, 20), (-20, 18.9),
            (-8.4, 20.1), (-8, 21.5), (-7.4, 21.9), (-2.6, 22.2), (-2, 21.8), (-1.6, 20.8), (3.6, 21.4), (4.0, 22.8), (4.6, 23.2),
                (6.6, 23.3), (7.3, 22.8), (7.6, 21.8), (7.2, 20.4), (6, 19.4), (2, 18.9), (-2, 18.6)],
          m, 34, codes=[SECONDARY, SECONDARY, SECONDARY, PRIMARY, SECONDARY, BARE, SECONDARY, BARE, SECONDARY, PRIMARY, SECONDARY, BARE, SECONDARY,
          BARE, SECONDARY, SECONDARY, SECONDARY, BARE, SECONDARY, BARE, HOT, HOT, HOT, HOT, HOT],
          wear=[0, 0.5, 0.8, 0.5, 0, 0.8, 0.9, 0.9, 0.7, 0, 0, 0.8, 0.9, 0.9, 0.7, 0, 0, 0.8, 0.9, 0.9, 1, 1, 0.8, 0.6, 0.2, 0], cap=(False, False), tone=0.5)  # fmt: skip
    molten(geo, m, 19, rng, 30, 0.62, 9, 0.8)
    for z, r, count in ((-22.1, 20.4, 26), (-5.0, 22.2, 30)):  # bands with rivets
        for k in range(count):
            stud(geo, m @ rotate("z", 360 * (k + 0.5) / count) @ move(r, 0, z) @ rotate("z", -90), 0.62)
    for k in range(10):  # ribs that stiffen the shell between the bands
        t = 36 * k + 18
        if abs(math.sin(math.radians(t)) - 1) < 0.25:
            continue
        slab(geo, (0.9, 1.7, 11), m @ rotate("z", t) @ matrix(vec(19.7, 0, -14.2), vec(0, 1, 0), unit(vec(1, 0, -0.1)), unit(vec(0.1, 0, 1))), SECONDARY)
    for x in (-1, 1):
        lathe(geo, [(17, 7.4), (20.2, 7.2), (20.8, 6.4), (21.4, 5.2), (23, 5.0), (23.6, 3.8), (28, 3.6), (28.4, 3.0)], look(axis, (x, 0, 0)), 18,
                codes=[SECONDARY, SECONDARY, BARE, SECONDARY, BARE, HOT, BARE], wear=[0, 0.5, 0.9, 0.3, 0.9, 0.9, 0.2, 1])
        for k in range(8):
            stud(geo, look(axis, (x, 0, 0)) @ rotate("z", 45 * k + 22) @ move(6.3, 0, 20.6) @ rotate("x", 90), 0.6, BARE, True)
        for z in (-9, 9):
            block(geo, (3, 3.4, 30), m @ move(x * 19.0, z * 0.9, -14) @ matrix(vec(0, 0, 0), vec(0, 1, 0), vec(x, 0, 0), vec(0, 0, 1)), 1.0,
                    SECONDARY, panel=0.4)
        # Chain from the rim to the foot, with which the bucket is tipped for cleaning
        chain(geo, [(m @ vec(*v, 1))[:3] for v in ((x * 12, -20.6, 5), (x * 14, -22.6, -10), (x * 12, -21.4, -22), (x * 8, -16.4, -33))], 0.5, 3.6)
    # Lip: a spout in front, with metal that runs down from it
    lip = look((-112, 6.4, 91), (0, 0.16, 1), UP)
    prism(geo, [(-5, -7.6), (3, -6.6), (6.5, -5.0), (9.4, -3.6), (10.4, -2.2), (10.4, 2.2), (9.4, 3.6), (6.5, 5.0), (3, 6.6), (-5, 7.6)], 3.4, lip,
            0.8, HOT, taper=0.6)
    for x in (-1, 1):
        bent(geo, [(lip @ vec(x * 7.0, 1.4, -4, 1))[:3], (lip @ vec(x * 6.0, 2.0, 2, 1))[:3], (lip @ vec(x * 3.6, 2.0, 8, 1))[:3],
                (lip @ vec(x * 2.4, 1.2, 10.4, 1))[:3]], [(0, 1.2), (0.6, 1.3), (1, 0.9)], 9, HOT, wear=[0.3, 0.6, 0.9])
    seam_light(geo, Plane(lip @ move(0, 1.7, 0)), [(z, 0.3 * math.sin(z)) for z in np.linspace(-6, 10, 6)], 4.4, 1.0, lift=0.15, code=ENGINE)

    def wall(a, b):
        r = np.interp(a, (-30, -25.5, -24.2, -20, -18.6, -9.4, -8, -2, -0.6, 2.4, 4.2), (16.8, 18.4, 20.5, 20.5, 19.4, 20.3, 22.2, 22.2, 21.4, 21.6, 23.4))
        t = np.arcsin(np.clip(b / r, -1, 1))
        return np.stack([-112 + np.sin(t) * r, a, 72 + np.cos(t) * r], -1)

    run = Sheet(wall, (0, 0, 1))
    for x0, long, w in ((0.0, 25, 3.2), (-5.5, 11, 1.3), (4.4, 17, 1.9), (11.5, 7, 1.2), (-12.5, 9, 1.5), (7.6, 9, 1.0)):
        seam_light(geo, run, [(6 - long * k, x0 + 0.35 * math.sin(k * 4 + x0)) for k in np.linspace(0, 1, 3 + int(long * 1.3))], w, 0.62, lift=0.5,
                code=ENGINE)
        p, n = (q[0] for q in run.at(6 - long, x0))
        clot(geo, look(p + n * 0.5, n), (w * 0.5, w * 0.75, w * 0.42), dice, 1.0, subdivisions=3 if w > 1.5 else 2)
    scab(geo, m @ move(0, 0, 7.5), 21.6, 1.7, 1.2, dice, 0.75, arc=(-240, 62))  # crust that has grown over the rim, but for the spout
    for k in range(20):  # old drips below it
        t = -236 + 298 * (k + float(dice.uniform(0.2, 0.8))) / 20
        drip(geo, (m @ rotate("z", t) @ vec(22.6, 0, 7.4, 1))[:3], float(dice.uniform(4, 15)), float(dice.uniform(0.7, 1.3)), dice, heat=0.75, sway=0.05)
    for t in (-228, -130, -118, -40, 20, 52):
        clot(geo, m @ rotate("z", t) @ move(21.6, 0, 8.3), dice.uniform(1.2, 2.2, 3) * (0.9, 1.3, 0.7), dice, 0.75)
    model.pivot("ladle", axis)
    model.point("muzzle_ladle", (-112, 6, 100), (0, 0, 1), 8)
    model.point("light_ladle", (-112, 22, 72), UP, 120)
    model.point("smoke_ladle", (-112, 12, 72), UP, 12)


# --- legs -----------------------------------------------------------------------------------


def leg(name, s):
    geo = model.part(name)
    hip, knee, ankle = vec(s * 32, -56, 0), vec(s * 45, -104, 9), vec(s * 53, -152, 3)
    drum(geo, look(hip + (s * 3, 0, 0), (s, 0, 0)), 17, 14, 18, SECONDARY, BARE, HOT, 8, light=STRIP, back=False)
    thigh, long = limb(hip + (s * 1, -6, 0), knee, [(0, 13, 14, 14, 5), (0.4, 16, 17, 17, 6), (0.85, 12.5, 13, 13, 5), (1, 11, 11, 11, 4)])
    cast(geo, thigh, [1, long * 0.32, long * 0.64, long - 2], iron(0.4), rng, gap=0.5, height=1.8, bevel=0.55, inset=1.5, rivet=0.55)
    ember(geo, thigh, long * 0.32, 1.4, 0.35, 0.6)
    ember(geo, thigh, long * 0.64, 1.4, 0.35, 0.6)
    drum(geo, look(knee, (s, 0, 0)), 15.5, 14.5, 16, SECONDARY, BARE, HOT, 8, light=STRIP)
    # Knee cap: a shield with a boss on it, bent round the joint
    cap = Sheet(lambda a, b: np.stack([knee[0] + b, knee[1] + 1 + a, knee[2] + 20.5 - 0.011 * a * a - 0.024 * b * b], -1), (0, 0, 1))
    casting(geo, cap, [(-17, -7), (-6, -12), (10, -10), (19, -4), (19, 4), (10, 10), (-6, 12), (-17, 7)], 1.6, PRIMARY, 0.55, radius=3, edge=0.6,
            border=1.6, sink=0.5, dome=0.8, base=-1.8, da=5, db=5, rivet=0.6, spacing=4.4)
    for x in (-1, 1):
        block(geo, (3.2, 9, 5), move(*(knee + (x * 6.5, 1, 16.2))), 1.0, SECONDARY)
    casting(geo, cap, [(-9, -4), (2, -6), (12, -2), (12, 2), (2, 6), (-9, 4)], 3.6, HOT, 0.35, radius=2, edge=0.7, border=1.0, sink=-0.4, dome=0.9,
            base=0, da=4, db=4)
    shin, long = limb(knee, ankle, [(0, 11, 11, 11, 4), (0.3, 17, 18, 19, 6), (0.62, 18.5, 18, 21, 7), (0.92, 15, 15, 15, 5), (1, 14, 14, 14, 5)])

    def pick(bay, facet):
        if facet == 3 and bay in (1, 2):
            return None  # rams in the calf
        return iron(0.35)(bay, facet)

    def wraps(bay):
        return ((6.5, 8.5), (0.5, 3.0), (3.0, 4.0), (4.0, 6.5)) if bay in (1, 2) else ((7.0, 8.0), (0.0, 1.5), (1.5, 3.5), (3.5, 5.5), (5.5, 7.0))

    cast(geo, shin, [3, long * 0.26, long * 0.52, long * 0.78, long - 0.5], pick, rng, gap=0.5, height=2.0, bevel=0.6, inset=1.7, wraps=wraps, rivet=0.55)
    for k in (0.26, 0.78):
        ember(geo, shin, long * k, 1.4, 0.35, 0.6)
    for x in (-6, 6):
        ram(geo, knee + (x, -4, -15), ankle + (x, 6, -19), 2.8, 0.55)
    for x in (-9, 9):
        ram(geo, hip + (s * 4 + x, -20, -16), knee + (x, 2, -15), 2.4, 0.5)
    # Fire door in the flank of the shin, with louvres
    door = Plane(matrix(knee * 0.42 + ankle * 0.58 + (s * 22.6, 0, 0), vec(0, 0, -s), unit(vec(s, 0.02, 0)), vec(0, -1, 0)))
    oven(geo, door, [(-8, -6.5), (-8, 6.5), (8, 6.5), (8, -6.5)], 1.6, 0.8, 2.0, STRIP, 0.28, SECONDARY, BARE, radius=2.4, tone=0.55, rivet=0.45,
            spacing=4, da=4, db=4)
    for k in range(5):
        block(geo, (10.4, 0.8, 2.4), door.m @ move(0, 0.2, (k - 2) * 2.7) @ rotate("x", 34), 0.4, HOT, 0.4)
    piping(geo, [knee + (s * 12, -8, -13), knee + (s * 19, -16, -12), ankle * 0.6 + knee * 0.4 + (s * 20.5, 0, -10), ankle + (s * 14.5, 8, -8)], 1.5,
            HOT, straps=(0.3, 0.6), flanges=(0.45,))
    hoop(geo, look(ankle + (0, 9, 0), (0, -1, 0), (0, 0, 1)), 16.5, 0, 0.9, 1.4, 22, 0.8)
    # Foot: a magnet between claws
    base = look(ankle, (0, -1, 0), (0, 0, 1))
    lathe(geo, [(-2, 13), (4, 15), (6, 18.6), (6.8, 19.6), (9.4, 20), (10.4, 19.4), (11, 18), (11, 14.5), (15, 14), (19, 13.4), (19.6, 12.6),
            (20, 11), (20.4, 6), (19.8, 5), (19.8, 0)], base, 28,
          codes=[SECONDARY, SECONDARY, SECONDARY, HOT, SECONDARY, SECONDARY, MACHINERY, ACCENT, ACCENT, BARE, BARE, SECONDARY, BARE, RUBBER],
          wear=[0, 0.4, 0.7, 0.9, 0.9, 0.9, 0.6, 0, 0.2, 0.4, 1, 1, 0.6, 0.9, 0], cap=(False, False), tone=0.5)  # fmt: skip
    for z in (13.2, 17.2):
        lathe(geo, [(z - 0.7, 14.5), (z, 14.9), (z + 0.7, 14.3)], base, 26, STRIP, emit=[0.2, 0.9, 0.2], cap=(False, False))
    for k in range(16):
        stud(geo, base @ rotate("z", 22.5 * k) @ move(20, 0, 8.2) @ rotate("z", -90), 0.7, BARE, True)
    for k, t in enumerate((90, 90 + 52, 90 - 52, 270 - 34, 270 + 34)):
        c, d = math.cos(math.radians(t)), math.sin(math.radians(t))
        out = vec(c, 0, d)
        far = (1.12, 1.0, 1.0, 0.86, 0.86)[k]
        foot = ankle + (0, -6, 0)
        claw(geo, [foot + out * 15, foot + out * 27 * far + (0, 3.5, 0), foot + out * 37 * far + (0, -6, 0), foot + out * 41 * far + (0, -18.5, 0)],
                [(5.4, 5.2), (5.0, 4.8), (3.6, 3.6), (0.7, 0.7)], up=UP)
        ram(geo, ankle + out * 13 + (0, 8, 0), foot + out * 26 * far + (0, 6, 0), 1.6)
    model.pivot(name, hip)


# --- back: chimneys, downcomers, the elevator for ore -----------------------------------------


def back():
    def right(geo):
        foot, top = (28, 74, -26), (28, 172, -31)
        m, long = chimney(geo, foot, top, 9.4, rng, bands=6, sides=20)
        hoop(geo, m, 9.2, long * 0.46, 0.9, 1.3, 20, 0.8)
        hoop(geo, m, 8.8, long * 0.80, 0.9, 1.3, 20, 0.8)
        balcony(geo, m, 9.3, long * 0.62, 3.0, arc=(130, 410), lamps=2)
        ladder(geo, (m @ vec(-3.5, -10.6, 6, 1))[:3], (m @ vec(-3.5, -9.6, long * 0.62, 1))[:3], -m[:3, 1])
        block(geo, (27, 14, 25), move(28, 77, -27), 4.0, SECONDARY, 0.5, bevel=1.0, panel=0.8)
        for x in (-8.5, 0, 8.5):  # stays of the footing
            block(geo, (3, 11, 3.4), move(28 + x, 77, -39.8), 0.9, SECONDARY, 0.65)
            stud(geo, matrix(vec(28 + x, 80.4, -41.4), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)), 0.8, BARE, True)
        # Downcomer: from the top of the furnace over the shoulder into the scrubber
        piping(geo, [(9, 96, -12), (11, 116, -14), (18, 128, -16), (36, 126, -20), (47, 110, -27), (49, 92, -31), (48, 72, -33)], 4.4, HOT,
                flanges=(0.16, 0.62), straps=(0.38, 0.86), sides=14, tone=0.35)
        # Scrubber: a tall tank at the corner of the back
        cap = look((48, 19, -33), UP, (0, 0, 1))
        tank(geo, cap, 10.2, 54, PRIMARY, (0.3, 0.72))
        hoop(geo, cap, 10.0, 28, 0.8, 1.2, 20, 0.7)
        gauge(geo, matrix(vec(44, 33, -43.4), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)), 1.7)
        valve(geo, matrix(vec(52.5, 34, -42.6), vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)), 2.1)
        for y in (30, 56):  # saddles that hold it to the body
            block(geo, (7, 4.4, 8), move(42.5, y, -27), 1.2, SECONDARY)
        piping(geo, [(48, 20, -33), (47, 8, -34), (38, -2, -30), (30, -8, -24)], 3.0, HOT, flanges=(0.3,), straps=(0.62,))
        piping(geo, [(55, 24, -28), (57, 12, -20), (52, 2, -10), (45, -3, -6)], 1.5, SECONDARY, straps=(0.3, 0.6))
        # Slag taps at the flank: chutes with metal that runs out of the body
        for y, k in ((-6, 1.0), (14, 0.8)):
            m = matrix(vec(42 + 5 * (y > 0), y, 4), vec(0, 0, -1), vec(0.35, 1, 0), vec(1, -0.35, 0))
            m[:3, :3] = np.stack([unit(m[:3, i]) for i in range(3)], 1)
            block(geo, (9.2 * k, 6.0, 5.0), m @ move(0, 0.6, -5.4), 1.4, SECONDARY, 0.55, panel=0.5)
            prism(geo, [(-6, -4 * k), (6.6, -3.6 * k), (8.2, -2.4 * k), (8.2, 2.4 * k), (6.6, 3.6 * k), (-6, 4 * k)], 2.2, m, 0.5, SECONDARY)
            for x in (-1, 1):
                bar(geo, (m @ vec(x * 3.6 * k, 1.8, -6, 1))[:3], (m @ vec(x * 3.1 * k, 1.8, 7.8, 1))[:3], 0.6, 1.3, HOT, up=m[:3, 1], bevel=0.3)
            face = Plane(m @ move(0, 1.3, 0))
            seam_light(geo, face, [(a, 0.3 * math.sin(a)) for a in np.linspace(-6, 8.5, 6)], 3.6 * k, 1.0, lift=0.1, code=ENGINE)
            for x, far, long in ((-1.4, 8.0, 7.5), (0.9, 8.3, 11), (2.3, 7.4, 5)):
                drip(geo, (m @ vec(x * k, 0.6, far, 1))[:3], long, 0.8, finekit.DICE, heat=0.9)
        gantry(geo, (52, 60, -14), (52, 60, -36), 3.4, lamps=3)
        windows(geo, TORSO, [(z, f) for z in np.arange(33, 62, 5.5) for f in (1.42, 1.72)], rng, 1.4, 0.6, 1.6)

    both(right)
    truss(hull, (-22, 146, -30), (22, 146, -30), 4.0, 6, 0.5, 0.3)
    truss(hull, (-20, 112, -28), (20, 112, -28), 4.6, 6, 0.5, 0.3)
    # Buckstays: beams that keep the wall of a furnace from bursting, tied from side to side
    for b in (3.10, 3.47, 3.65, 3.90):
        strap(hull, TORSO, [(a, b) for a in np.linspace(12.5, 81, 14)], 3.4, 2.4, SECONDARY, 0.5, base=0.6, step=6)
        strap(hull, TORSO, [(a, b) for a in np.linspace(12.5, 81, 14)], 1.3, 4.6, SECONDARY, 0.6, base=2.0, step=6)
        for a in (16, 45, 77):
            block(hull, (5.0, 2.2, 4.0), TORSO.frame(a, b, 4.4), 1.0, SECONDARY, 0.6, panel=0.4)
    for a in (16, 77):
        line = TORSO.at(np.full(9, float(a)), np.linspace(3.06, 3.94, 9))
        pipe(hull, list(line[0] + line[1] * 5.2), 0.75, 8, BARE)
    # Charging door of the furnace, half open, with its platform
    door = Sheet(lambda a, b: TORSO.at(a, b)[0] + TORSO.at(a, b)[1] * 5.2, (0, 0, -1), (0.05, 0.002))
    b0 = 3.285
    wide = 1 / metres(TORSO, 58, b0)[1]
    ring = [(58 + 8.6 * math.cos(t), b0 + 8.6 * math.sin(t) * wide) for t in np.arange(20) * 2 * math.pi / 20]
    oven(hull, door, ring, 2.2, 1.0, 2.2, ENGINE, 0.42, SECONDARY, BARE, radius=0.8, tone=0.6, rivet=0.6, spacing=4, da=4, db=4 * wide)
    p, n = (q[0] for q in door.at(58, b0))
    side = unit(np.cross(n, UP))
    for k in range(5):  # grate
        x = (k - 2) * 2.4
        h = math.sqrt(5.9**2 - x * x)
        bar(hull, p + side * x + (0, -h, 0) + n * 0.8, p + side * x + (0, h, 0) + n * 0.8, 0.5, 0.7, HOT, up=n, bevel=0.2)
    hinge = p + side * 9.4 + n * 2.6
    leaf = matrix(hinge, unit(side * -0.35 + n * 0.94), np.cross(UP, unit(side * -0.35 + n * 0.94)), vec(*UP))
    leaf = leaf @ move(8.0, 0, 0) @ rotate("x", -90)
    lathe(hull, [(-1.6, 0), (-1.6, 6.6), (-1.0, 7.6), (0.6, 7.8), (1.2, 7.3), (1.4, 6.2), (0.9, 5.6), (0.9, 2.6), (1.7, 2.2), (1.7, 0)], leaf, 24,
            codes=[HOT, HOT, SECONDARY, BARE, SECONDARY, SECONDARY, PRIMARY, SECONDARY, SECONDARY], wear=[0, 0, 0.8, 0.9, 0.9, 0.5, 0, 0, 0.9, 0.3],
            cap=(False, False))
    for z in (-4, 4):
        block(hull, (12, 1.6, 2.2), leaf @ rotate("x", 90) @ move(-3.4, -1.6, z), 0.7, SECONDARY)
    lathe(hull, [(-6.5, 1.3), (6.5, 1.3)], look(hinge, UP, (0, 0, 1)), 12, BARE)
    q = TORSO.at(43.0, b0)[0][0]
    gantry(hull, q + side * 13 + (0, 0, -5.2), q - side * 13 + (0, 0, -5.2), 4.4, lamps=2)
    # Headers with valves on the other side, and ladders between the floors
    for k in range(3):
        a = 30 + 4.6 * k
        piping(hull, list(TORSO.at(np.full(6, a), np.linspace(3.66, 3.90, 6))[0] + (0, 0, -4.6)), 1.35, (HOT, SECONDARY, HOT)[k], flanges=(0.3, 0.7),
                sides=10)
        valve(hull, TORSO.frame(a, 3.78 + 0.04 * (k - 1), 6.2), 1.8)
    for a, b in ((52, 3.74), (52, 3.84), (18.5, 3.22)):
        gauge(hull, TORSO.frame(a, b, 2.0), 1.7)
    for a, b, w, h in ((70, 3.24, 11, 8), (33, 3.22, 12, 7), (70, 3.80, 10, 8), (90, 3.3, 12, 6), (90, 3.72, 12, 6)):
        finekit.dress(hull, TORSO, a, b, w, h, 2.0, 1.6, codes=(SECONDARY, PRIMARY), turn=0)
    # Elevator: buckets of ore on their way from the hip to the throat of the furnace
    foot, top = vec(30, -58, -40), vec(-7, 104, -44)
    way = unit(top - foot)
    long = float(np.linalg.norm(top - foot))
    m = look(foot, way, (0, 0, -1))
    for x in (-6.5, 6.5):
        beam(hull, (m @ vec(x, 0, 0, 1))[:3], (m @ vec(x, 0, long, 1))[:3], 2.4, 5.0, m[:3, 1], SECONDARY, plates=9)
        slab(hull, (0.7, 0.9, long), m @ move(x, 3.0, long / 2), BARE)
    for k in range(18):
        z = long * (k + 0.5) / 18
        slab(hull, (13, 0.8, 1.0), m @ move(0, -2.0, z), BARE)
        lathe(hull, [(-5.6, 1.0), (-5.4, 1.2), (5.4, 1.2), (5.6, 1.0)], m @ move(0, 0.4, z) @ rotate("y", 90), 9, HOT)
        if k % 2:
            for s in (1, -1):
                pipe(hull, [(m @ vec(s * 6.0, -1.8, z - long / 36, 1))[:3], (m @ vec(-s * 6.0, -1.8, z + long / 36, 1))[:3]], 0.35, 4, SECONDARY)
    slab(hull, (10.4, 0.5, long), m @ move(0, 1.7, long / 2), RUBBER)
    for k in range(int(long / 2.6)):  # cleats of the belt
        slab(hull, (10.4, 0.5, 0.5), m @ move(0, 2.1, 2.6 * k + 1), MACHINERY)
    dice = np.random.default_rng(8)
    for k in range(12):
        z = long * (k + 0.35) / 12
        at = m @ move(0, 2.2, z)
        prism(hull, [(-3.4, -4.4), (-3.0, -4.8), (3.0, -4.8), (4.2, -4.2), (4.2, 4.2), (3.0, 4.8), (-3.0, 4.8), (-3.4, 4.4)], 4.2,
                at @ move(0, 1.6, 0), 0.5, (PRIMARY, SECONDARY)[k % 2], taper=-0.9)
        for y, w in ((3.0, 1.0), (0.2, 0.7)):
            block(hull, (10.6 + y * 0.5, w, 8.4 + y * 0.5), at @ move(0, y, 0.3), 1.0, SECONDARY, 0.55)
        if k % 3 != 1:  # ore, still hot from the roasting
            lathe(hull, [(3.2, 3.0), (4.0, 2.4), (4.4, 0)], at @ rotate("x", -90), 10, STRIP, emit=[0.2, 0.3, 0.4], cap=(False, False))
            for j in range(5):
                t = 2 * math.pi * j / 4 + k + float(dice.uniform(-0.5, 0.5))
                far = 0.8 if j == 0 else float(dice.uniform(1.7, 3.0))
                clot(hull, at @ move(math.cos(t) * far * 1.2, 4.2 + 0.7 * (j == 0), math.sin(t) * far) @ rotate("y", 77 * j), dice.uniform(1.1, 2.6,
                        3), dice, 0.9, rough=0.2)
    for z in (0.0, long):
        wheel = m @ move(0, 0, z) @ rotate("y", 90)
        lathe(hull, [(-8.8, 0), (-8.8, 2.0), (-8.4, 2.4), (-8.2, 5.2), (-8.0, 5.8), (8.0, 5.8), (8.2, 5.2), (8.4, 2.4), (8.8, 2.0), (8.8, 0)], wheel,
                20, SECONDARY, wear=[0.3, 0.9, 0.5, 0.5, 0.9, 0.9, 0.5, 0.5, 0.9, 0.3], cap=(False, False))
        for x in (-9.4, 9.4):
            gear(hull, wheel @ move(0, 0, x), 6.6, 1.2, 16, HOT, inner=0.3)
    for z, y in ((0.30, 11), (0.55, 7), (0.82, 14)):
        p = foot + way * long * z
        for x in (-5, 5):
            bar(hull, p + (x, 0, 2), p + (x * 0.8, 4, y), 0.9, 0.9, SECONDARY)
    # Hopper on top, half full of glowing ore
    hop = look((-6, 98, -28), UP, (0, 0, 1))
    lathe(hull, [(-9, 7), (0, 8), (8.4, 13.2), (8.8, 14.0), (9.6, 14.4), (11.6, 14.4), (12.2, 13.8), (12.2, 12.6), (8, 11.6)], hop, 20,
            codes=[SECONDARY, PRIMARY, SECONDARY, BARE, SECONDARY, BARE, SECONDARY, HOT], wear=[0, 0.2, 0.2, 0.8, 0.9, 0.9, 1, 1, 0], cap=(True, False))
    for k in range(10):
        slab(hull, (0.7, 1.5, 10), hop @ rotate("z", 36 * k) @ matrix(vec(10.9, 0, 4.2), vec(0, 1, 0), unit(vec(1, 0, -0.62)), unit(vec(0.62, 0, 1))),
                SECONDARY)
    molten(hull, hop @ move(0, 0, 9), 11.8, rng, 18, 0.75, 6, 1.0)
    for k in range(11):
        t, far = k * 2.4, 3.0 + 6.5 * math.sqrt((k + 0.5) / 11)
        clot(hull, hop @ move(math.cos(t) * far, math.sin(t) * far, 9.4), dice.uniform(1.2, 2.3, 3), dice, 0.9, rough=0.3)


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
