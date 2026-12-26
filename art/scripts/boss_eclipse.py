"""Builds Eclipse, the last boss: a sun with a black disc in front of it.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_eclipse.py

From the front there is nothing but the disc, with flames of gold around its rim and six buds on
slender arms. From the side one sees what it hides: a barrel of six shells, black outside and gilded
inside, around a white heart in a lantern of golden ribs; behind it the stern, drawn out like the
handle of a mirror. It ends in a ring of fire around a black cone: a small eclipse of its own.

Most cuts of the trailer show her from close by. The disc is made of blades that wind into the eye and
carry fine golden lines, too thin to be seen from afar, where it has to be black. The eye has an iris
that really opens, under a dial with the phases of an eclipse. The rest is a cathedral: lames like
scales, galleries and tall windows with single lit panes, buttresses with statues.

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
from citadelkit import Face, tone  # noqa: E402
from crownkit import (  # noqa: E402
    BLACK, DEGREE, GOLD, LEAF, Round, Swirl, arcade, ball, band, bar, beads, chart, coil, crockets, curve, curved, emblem, feathers, finial, herald, jewel,
    lame, lancet, leaf, loft, minster, panes,
    polished, raised, ray, ringed, rope, scroll, six, spin, studs, sweep, thread, tongue, trim, turned, vanes,
)  # fmt: skip
from shipkit import (  # noqa: E402
    ENGINE, HEART, HOT, LENS, MACHINERY, RUBBER, STRIP, UPRIGHT, Geo, Model, Surface, lathe, look, matrix, move, pipe, plate, rotate, slab, unit, vec,
)  # fmt: skip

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

RADII = (44.0, 62.0, 90.0, 122.0, 150.0)  # trenches between the rings of blades
COUNTS = (3, 3, 6, 6)  # blades of each ring in a sector
GAP = 0.72  # half of the slot between two blades
WINDING = 60.0  # degrees by which the blades wind around her on their way from the rim to the eye


def wind(a):
    """The blades follow the light that streams into the eye, see INFLOW in src/view/hazards/Corona.ts."""
    return WINDING * ((159 - FACE.zr(a)[:, 1]) / 144) ** 2


BLADES = Swirl(FACE.profile, DEGREE, (1, 0), wind)


def ring_at(r):
    """Where on the face a radius lies."""
    a = np.linspace(0, FACE.length, 400)
    return float(np.interp(r, FACE.zr(a)[:, 1], a))


def face_blade(geo, rng, k, b0, b1):
    """One blade of the black face: lacquer with an engraved border, raised at the edge where it lies
    over its neighbour. Seen from afar the face is black, from close by it is goldsmith's work."""
    a0, a1 = ring_at(RADII[k] + 1.5), ring_at(RADII[k + 1] - 1.5)
    side = lambda a: math.degrees(GAP / float(FACE.zr(a)[0, 1]))  # noqa: E731
    rise = (1.7, 1.5, 1.3, 1.1)[k]
    lift = lambda _a, b: rise * np.clip(1 - (np.asarray(b) - b0) / (b1 - b0), 0, 1) ** 1.4  # noqa: E731
    outline = [(a0, b0 + side(a0)), (a1, b0 + side(a1)), (a1, b1 - side(a1)), (a0, b1 - side(a0))]
    rings = [(0, -2.6, 0), (0, -0.5, 0.2), (0.45, 0, 0.4), (1.6, -0.34, 0), (2.2, 0.02, 0.2)]
    plate(geo, BLADES, outline, rings, BLACK, codes=[RUBBER, *[BLACK] * 3], da=7.0, db=(b1 - b0) / 3, tone=0.30 + 0.16 * float(rng.random()), lift=lift)
    middle, long, wide = (a0 + a1) / 2, a1 - a0, math.radians(b1 - b0) * (RADII[k] + RADII[k + 1]) / 2
    # The edge that lies on top is drawn in gold
    rows = np.linspace(a0 + 0.6, a1 - 0.6, 7)
    thread(geo, BLADES, [(a, b0 + side(a) * 1.55) for a in rows], 0.55, 0.32, LEAF, lift=lift)
    if k == 0:
        for turn, flip in ((8, False), (-8, True)):
            scroll(geo, BLADES, middle - 5.0, (b0 + b1) / 2, 11.0, turn, "f", flip, 0.34, 0.24, count=17, lift=lift)
    elif k == 1:
        scroll(geo, BLADES, middle, (b0 + b1) / 2, 18.5, 8, "s", False, 0.42, 0.28, lift=lift, count=26)
        for a, turn in ((middle + 4.5, 28), (middle - 4.5, 208)):
            scroll(geo, BLADES, a, (b0 + b1) / 2 + (2.4 if turn < 90 else -2.4) / 1.3, 6.5, turn, "f", turn > 90, 0.30, 0.2, count=16, lift=lift)
    elif k == 2:
        # A blind window, like those of a cathedral, with a stone at its foot
        where = chart(BLADES, middle - long * 0.36, (b0 + b1) / 2)
        x, y = np.array((0, 0, 0.45, 0.68, 0.86, 1.0, 0.86, 0.68, 0.45)) * long * 0.74, np.array((-1, 1, 1, 0.80, 0.44, 0, -0.44, -0.80, -1)) * wide * 0.24
        low = lambda a, b: lift(a, b)  # noqa: E731
        plate(geo, BLADES, where(x, y), [(0, -0.3, 0), (0, 0.30, 0.3), (0.3, 0.5, 0.4), (0.9, 0.46, 0), (1.15, 0.1, 0)], BLACK, da=6, tone=0.5, lift=low)
        thread(geo, BLADES, where(np.linspace(2.4, long * 0.66, 5), np.zeros(5)), 0.5, 0.34, LEAF, lift=lambda a, b: lift(a, b) + 0.1,
               scale=np.linspace(1.2, 0.3, 5))  # fmt: skip
    else:
        # Tongues of fire in relief, black on black, that lick towards the rim
        foot = BLADES.frame(a0 + 2.6, (b0 + b1) / 2, 0.25 + rise * 0.38)
        tongue(geo, foot, long * 0.78, wide * 0.36, 1.5, 0.085, 0.0, BLACK, 0.55, 6)
        for s in (1, -1):
            x = np.linspace(0, 1, 8)
            y = s * wide * 0.27 * (1 - x) ** 0.6 + np.sin(x * 2 * math.pi * 1.12) * 0.085 * long * 0.78 * (0.3 + 0.7 * x)
            thread(geo, BLADES, chart(BLADES, a0 + 2.6, (b0 + b1) / 2)(x * long * 0.86, y), 0.34, 0.24, LEAF, lift=lift, scale=1.1 - 0.7 * x)


def face_sector(geo, rng):
    """The black face: four rings of blades that wind into the eye, and the works in the trenches
    between them. The slots carry light when she drinks."""
    bed = Swirl([(z - 3.4, r) for z, r in FACE.profile], DEGREE, (1, 0), wind)
    plate(geo, bed, [(0, -30), (bed.length, -30), (bed.length, 30), (0, 30)], [(0, -2.0, 0), (0, 0, 0)], MACHINERY, db=5, da=8)
    for k, count in enumerate(COUNTS):
        for i in range(count):
            face_blade(geo, rng, k, -30 + 60 * i / count, -30 + 60 * (i + 1) / count)
    for r, teeth in ((62.0, 9), (90.0, 12)):
        # Wheels that turn the blades
        a = ring_at(r)
        rail = np.linspace(-30, 30, 13)
        for off, code in ((-1.05, HOT), (1.05, BLACK)):
            p, n = raised(BLADES, [(a + off, b) for b in rail], -2.6)
            sweep(geo, p, n, [(-0.28, -0.6, 0), (-0.28, 1.5, 0.4), (0.28, 1.5, 0.4), (0.28, -0.6, 0)], code, 0.5)
        for i in range(teeth):
            slab(geo, (60 / teeth * r / DEGREE * 0.42, 1.0, 1.5), BLADES.frame(a - 0.35, -30 + 60 * (i + 0.5) / teeth, -2.4), HOT, 0.45)
    # A scale, as on the instruments of the men who first foretold her
    a = ring_at(122.0)
    for i in range(30):
        long = 2.0 if i % 5 == 0 else 1.1
        b = -30 + 2 * i
        thread(geo, BLADES, [(a - 1.0, b), (a - 1.0 + long, b)], 0.5 if i % 5 == 0 else 0.3, 0.3, LEAF, lift=-0.75)
    p, n = raised(BLADES, [(a, b) for b in np.linspace(-30, 30, 13)], -0.8)
    sweep(geo, p, n, [(-1.25, -2.4, 0), (-1.25, 0, 0.2), (1.25, 0, 0.2), (1.25, -2.4, 0)], BLACK, 0.3)


def channels(model):
    """Lines of light in the slots, from the rim to the eye: one part for each ring of blades. The rig
    lights them one after the other, from the outside to the inside."""
    for k, (r0, r1) in enumerate(zip(RADII, RADII[1:])):
        geo = model.part(f"channel_{4 - k}")
        r1 -= 0.4
        for i in range(6 * COUNTS[k]):
            b = 30 + 60 / COUNTS[k] * i
            main = COUNTS[k] == 3 or i % 2 == 0
            t = np.linspace(0, 1, 9)
            wide = (1.3 if main else 0.95) * np.ones(9) if main or k == 3 else 0.95 * np.clip(0.2 + t * 1.6, 0, 1)
            ray(geo, BLADES, [(ring_at(r0 + (r1 - r0) * x), b) for x in t], wide, (0.72 + 0.23 * t) * np.clip(0.3 + wide, 0, 1), -0.62)
        # The arc that gathers the lines of this ring
        n = 120
        ray(geo, BLADES, [(ring_at(r0 + (0.6 if k == 0 else 0)), 360 * i / n) for i in range(n + 1)], 0.9, 0.7, -0.45)


# Sections of the rim as rows of `ringed`: the front, down to the groove for the corona, and the back
RIM_FRONT = [
    (79.8, 149.5, BLACK), (82.1, 149.8, GOLD, 0.2), (83.0, 150.15, GOLD), (83.65, 150.8, GOLD), (83.85, 151.55, GOLD), (83.65, 152.3, GOLD),
    (83.0, 152.9, BLACK, 0.2), (82.3, 153.15, BLACK), (82.3, 155.35, GOLD),
    (82.75, 155.5, GOLD, 0.2), (83.05, 156.0, GOLD), (82.9, 156.5, GOLD), (82.4, 156.85, BLACK, 0.2), (81.4, 157.0, BLACK), (80.3, 157.35, BLACK),
    (79.6, 158.0, GOLD, 0.2), (79.35, 158.7, GOLD), (78.8, 159.15, GOLD),
    (78.1, 159.25, GOLD), (77.4, 159.0, GOLD), (77.0, 158.5, BLACK, 0.2), (76.2, 158.4, GOLD), (75.7, 158.9, GOLD), (75.0, 158.9, RUBBER),
    (74.4, 156.8, RUBBER),
]  # fmt: skip
RIM_BACK = [
    (65.6, 156.8, RUBBER), (65.0, 158.9, GOLD), (64.3, 159.1, GOLD), (63.7, 158.7, BLACK, 0.2), (62.6, 158.4, BLACK), (61.6, 157.6, BLACK),
    (60.8, 156.4, GOLD, 0.2), (60.0, 156.3, GOLD), (59.2, 155.7, GOLD),
    (58.9, 154.9, BLACK, 0.2), (57.6, 154.6, BLACK), (56.4, 153.6, GOLD, 0.2), (55.4, 152.8, GOLD), (54.9, 151.6, GOLD), (55.1, 150.4, BLACK, 0.2),
    (55.4, 149.6, BLACK),
]  # fmt: skip


def rim(hull, light):
    """Forged ring around the disc: two rolls of gold and between them a groove for stones. Its flank
    holds the root of the corona."""
    ringed(hull, np.eye(4), RIM_FRONT, 96, 0.55)
    ringed(hull, np.eye(4), RIM_BACK, 96, 0.5)
    ringed(light, np.eye(4), [(74.4, 156.8, STRIP, 0, 0.7), (72.5, 157.7, STRIP, 0, 1), (67.5, 157.7, STRIP, 0, 1), (65.6, 156.8, STRIP, 0, 0.7)], 96)
    # Behind the rim a second line, that shines on the shells
    ringed(light, np.eye(4), [(55.2, 148.4, STRIP, 0, 0.5), (54.9, 146.6, STRIP, 0, 0.8), (54.6, 144.8, STRIP, 0, 0.5)], 90)


FLAMES = (-30.0, -23.2, -17.4, -11.6, 11.6, 17.4, 23.2)  # angles in a sector: spears and tongues in turn
LICKS = (-26.8, -20.3, -14.4, -8.8, 8.8, 14.4, 20.3, 26.8)


def flame_at(geo, angle, long, wide, thick, sway, z=70.0, r=157.6, lean=0.12, **more):
    """One flame of the rim, bent a little to the stern."""
    t = math.radians(angle)
    m = look(vec(math.sin(t) * r, math.cos(t) * r, z), unit(vec(math.sin(t), math.cos(t), -lean)), FRONT)
    tongue(geo, m, long, wide, thick, sway, **{"code": LEAF, "core": GOLD, **more})
    return m


def flames_sector(geo):
    """Spears and tongues of flame between two arms, as on old pictures of the sun: hammered gold with a
    ridge, in sockets on the rim. Small ones lick up between them, in front of the light."""
    for i, angle in enumerate(FLAMES):
        s = 1 if angle > 0 else -1
        great = i == 0
        long = 50 if great else 23 if i in (3, 4) else 33 if i in (2, 5) else 28
        wavy = i in (1, 3, 4, 6)
        if wavy:  # they lean away from the middle on both sides
            m = flame_at(geo, angle, long, 9.2, 5.2, 0.115 * s, tone=0.5, lean=0.10, steps=13)
        else:
            m = flame_at(geo, angle, long, 10.4 if great else 7.4, 6.4 if great else 4.6, 0.0, steps=6, code=GOLD, core=BLACK, tone=0.6)
        # Socket: a cup with a rolled lip, clasped by leaves
        w = 5.6 if great else 4.3
        ringed(geo, m, [(-2.2, w * 0.72, BLACK), (-0.4, w * 0.80, GOLD), (0.6, w * 0.92, GOLD, 0.2), (1.4, w * 0.76, BLACK), (2.4, w * 0.70, GOLD, 0.2),
               (3.1, w * 0.52, BLACK)], 10, 0.5)  # fmt: skip
        if great:
            for x in (0.13, 0.17):  # rings around the shaft
                ringed(geo, m @ move(0, 0, 50 * x) @ rotate("z", 45), [(-0.5, 3.4, GOLD), (0, 4.0, GOLD, 0.2), (0.5, 3.4, GOLD), (0.5, 1.0, GOLD)], 12, 0.6)
            for side in (1, -1):
                tongue(geo, m @ move(side * 4.6, 0, 1.0) @ rotate("y", side * 20), 17, 4.2, 3.2, side * 0.12, code=GOLD, steps=8)
    for i, angle in enumerate(LICKS):
        s = 1 if angle > 0 else -1
        flame_at(geo, angle, (15, 11, 13, 9)[min(i, 7 - i)], 4.4, 2.8, 0.13 * s, z=66.8, r=157.8, lean=0.3, steps=8, tone=0.5)
        flame_at(geo, angle + 1.5 * s, (8, 7, 8, 6)[min(i, 7 - i)], 3.0, 2.2, -0.12 * s, z=75.4, r=158.2, lean=-0.10, steps=4, code=LEAF, tone=0.6)


def rim_sector(geo):
    """What a goldsmith sets into the rim: stones and studs in the groove, a row of teeth under it."""
    groove = Round([(82.3, 153.2), (82.3, 155.3)], DEGREE, (1, 0), smooth=False)
    for i in range(6):
        jewel(geo, groove.frame(1.05, -25 + 10 * i), 0.92, 0.16, sides=8, high=0.9)
        beads(geo, groove, [(1.05, -30 + 10 * i + d) for d in (-0.8, 0.8)], 0.55, GOLD)
        for s in (1, -1):
            scroll(geo, groove, 1.05, -30 + 10 * i + s * 3.2, 4.6, 90, "s", s < 0, 0.26, 0.24, count=13)
    flank = Round([(81.4, 157.05), (80.3, 157.4)], DEGREE, (0.3, 1), smooth=False)
    for i in range(40):
        slab(geo, (2.1, 0.9, 1.0), flank.frame(0.55, -29.25 + 1.5 * i, 0.2), GOLD, 0.45 + 0.2 * (i % 2))
    back = Round([(63.7, 158.7), (60.9, 156.5)], DEGREE, (-0.3, 1), smooth=False)
    for i in range(12):
        slab(geo, (5.0, 0.8, 1.9), back.frame(1.7, -27.5 + 5 * i, 0.15), BLACK if i % 4 else GOLD, 0.5)


def back_sector(geo, rng):
    """Back of the mirror: gilded coffers under ribs that run out to the rim, a gallery around the rim,
    pipes to the heart, and the clasps that hold the shells."""
    bed = Round([(z + 1.2, r) for z, r in BACK.profile], DEGREE, (-1, 0.2))
    plate(geo, bed, [(0, -30), (bed.length, -30), (bed.length, 30), (0, 30)], [(0, -4.0, 0), (0, 0, 0)], MACHINERY, da=26, db=7.5)
    cuts = [0.6, 24, 50, 76, BACK.length - 0.5]
    for i, (a0, a1) in enumerate(zip(cuts, cuts[1:])):
        n = (6, 4, 4, 2)[i]
        for k in range(n):
            b0, b1 = -28.2 + 56.4 * k / n, -28.2 + 56.4 * (k + 1) / n
            inner = [(a0 + 0.5, b0 + 0.35), (a1 - 0.5, b0 + 0.45), (a1 - 0.5, b1 - 0.45), (a0 + 0.5, b1 - 0.35)]
            code = LEAF if (i + k) % 3 == 0 else GOLD if (i + k) % 3 == 1 else BLACK
            plate(geo, BACK, inner, [(0, -1.2, 0), (0, 0.8, 0.6), (1.9, 1.1, 0.3), (2.8, 0.1, 0)], code, db=9.4, tone=tone(rng))
    with polished(geo, (GOLD,)):
        for i, (a0, a1) in enumerate(zip(cuts, cuts[1:])):
            n = (6, 4, 4, 2)[i]
            for k in range(n):
                b = -28.2 + 56.4 * (k + 0.5) / n
                if i and abs(b) > 8:
                    beads(geo, BACK, [((a0 + a1) / 2, b)], 3.0 - 0.3 * i, GOLD if (i + k) % 3 != 1 else BLACK, high=0.5, lift=0.1)
            trim(geo, BACK, [(a0, -28), (a0, 28)], 2.0, 1.9, GOLD, step=11.2)
        for s in (1, -1):
            b0, b1 = sorted((s * 4.4, s * 26.8))
            arcade(geo, BACK, rng, 4.0, b0, b1, 14.0, 11.0, 1.6, 0.75, deep=1.3)
        for angle, wide, high in ((0, 7.5, 9.0), (-29.6, 5.0, 6.0)):
            # Ribs: tall at the hub, flat at the rim
            spots = np.linspace(4, BACK.length - 2, 7)
            p, n = BACK.at(spots, np.full(7, angle))
            grow = np.linspace(0.5, 1.0, 7)
            bar(geo, p, n, wide, high, BLACK, 0.4, base=-1.5, taper=grow)
            bar(geo, p + n * (high * grow)[:, None], n, wide * 0.5, 1.5, GOLD, base=-0.5, taper=np.linspace(0.6, 1.0, 7))
        for b in (-15, 15):
            ray(geo, BACK, [(a, b) for a in np.linspace(26, 86, 5)], np.linspace(0.8, 1.3, 5), np.linspace(0.3, 0.7, 5), 1.5)
            pipe(geo, [BACK.frame(a, b * 1.18, 1.6)[:3, 3] for a in np.linspace(24, 100, 5)], 0.9, 8, HOT)
        # Clasps that held the shell: finished, and dimly lit, when it is gone
        for b in (-17, 17):
            m = BACK.frame(24.5, b) @ UPRIGHT
            ringed(geo, m, [(-1, 6.2, BLACK), (1.4, 6.2, GOLD), (2.2, 5.7, GOLD), (2.4, 5.0, BLACK), (4.6, 4.6, GOLD), (5.4, 4.1, GOLD), (5.4, 3.2, HOT),
                   (2.6, 2.7, STRIP, 0, 0.3), (2.4, 0, STRIP, 0, 0.5)], 16, 0.5)  # fmt: skip
            for k in range(4):
                slab(geo, (1.6, 2.4, 3.0), m @ rotate("z", 90 * k + 45) @ move(5.9, 0, 1.6), HOT, 0.5)


# --- the eye ------------------------------------------------------------------------------------

COLLAR = [(87.0, 39.4), (89.5, 35.6), (91.8, 31.6)]  # the dial, a cone around the eye
COLLAR_RIM = [
    (82.6, 43.7, BLACK), (84.9, 43.4, GOLD, 0.2), (85.6, 43.0, BLACK), (85.4, 40.6, GOLD), (86.2, 40.3, GOLD, 0.2), (87.0, 39.8, BLACK), (87.0, 39.4, BLACK),
    (89.5, 35.6, BLACK), (91.8, 31.6, GOLD),
    (92.5, 31.45, GOLD, 0.2), (93.1, 31.0, GOLD), (93.2, 30.4, GOLD), (92.9, 29.9, BLACK, 0.2), (92.5, 29.6, BLACK), (93.9, 27.3, GOLD),
    (94.9, 27.2, GOLD, 0.2), (95.9, 26.7, GOLD),
    (96.45, 25.9, GOLD), (96.6, 24.9, GOLD), (96.3, 24.0, GOLD), (95.6, 23.4, BLACK, 0.2), (94.6, 23.2, BLACK), (93.6, 22.9, GOLD), (93.0, 23.0, HOT, 0.2),
    (92.7, 24.6, BLACK),
]  # fmt: skip
PHASES = 12


def phase(geo, dial, b, i):
    """One of the signs around the eye, laid into the dial: a sun and the shadow that crosses it, whole
    and crowned with rays at the first, gone at the seventh."""
    where, r = chart(dial, 4.7, b), 1.75
    turns = np.linspace(0, 2 * math.pi, 24, endpoint=False)
    thread(geo, dial, where(np.cos(turns) * r, np.sin(turns) * r), 0.42, 0.32, LEAF, 0.7, closed=True)
    away = i if i <= PHASES / 2 else i - PHASES
    if away == 0:
        beads(geo, dial, [tuple(where(0, 0))], 0.95, LEAF)
        for t in turns[::3]:
            thread(geo, dial, where(np.cos(t) * np.array((r + 0.45, r + 1.05)), np.sin(t) * np.array((r + 0.45, r + 1.05))), 0.34, 0.28, LEAF, 0.7)
    elif abs(away) == PHASES / 2:
        beads(geo, dial, [tuple(where(0, 0))], 0.32, LEAF)
    else:
        # The edge of the shadow is a circle of the same size, as far as it lies in front of the sun.
        shift = 2 * r * away / (PHASES / 2)
        half = math.acos(abs(shift) / (2 * r)) * 0.97
        t = np.linspace(-half, half, 14) + (math.pi if shift > 0 else 0)
        swell = 0.35 + 0.65 * np.cos(np.linspace(-1, 1, 14) * math.pi / 2)
        thread(geo, dial, where(np.sin(t) * r, shift + np.cos(t) * r), 0.86, 0.34, LEAF, 0.7, swell)


def eye_socket(hull):
    """Collar around the eye: a rope of gold, a dial with the phases, and a lip with lashes. The blades
    of the iris lie under it."""
    with polished(hull, reach=6.0):
        ringed(hull, np.eye(4), COLLAR_RIM, 78, 0.5)
    with polished(hull, reach=6.0):
        rope(hull, move(0, 0, 85.7), 41.75, 0.95, 56, LEAF, steps=3, sides=5)
        dial = Round(COLLAR, DEGREE, (1, 0.6))
        for i in range(PHASES):
            phase(hull, dial, -30 * i, i)
            jewel(hull, dial.frame(6.3, 30 * i + 15), 0.5, 0.0, sides=8)
        for i in range(120):
            if i % 5 != 0:
                thread(hull, dial, [(8.0, 3 * i), (8.9, 3 * i)], 0.26, 0.22, LEAF)
            else:
                beads(hull, dial, [(8.35, 3 * i)], 0.36, LEAF)
        thread(hull, dial, [(7.55, 3 * i) for i in range(120)], 0.24, 0.2, LEAF, closed=True)
        thread(hull, dial, [(1.9, 3 * i) for i in range(120)], 0.24, 0.2, LEAF, closed=True)
        for i in range(12):
            for s in (1, -1):
                scroll(hull, dial, 6.3, 30 * i + 15 + s * 0.9, 4.2, 180 - s * 14, "f", s < 0, 0.30, 0.22, count=15)
        inner = Round([(92.5, 29.6), (93.9, 27.3)], DEGREE, (1, 0.5), smooth=False)
        beads(hull, inner, [(1.35, 6 * i) for i in range(60)], 0.68, GOLD)
        # Lashes that reach over the blades
        for i in range(24):
            t = math.radians(15 * i + 7.5)
            d = vec(math.sin(t), math.cos(t), 0)
            tongue(hull, look(d * 23.4 + FRONT * 93.9, -d - FRONT * 0.25, FRONT), 3.0 if i % 2 else 4.0, 2.7, 0.7, 0.0, code=BLACK if i % 2 else LEAF, steps=4)
    # Barrel under the blades: the floor on which they slide, then rings, deeper and deeper
    ringed(hull, np.eye(4), [(70.8, 24.0, BLACK), (86.8, 24.0, BLACK), (86.8, 42.6, BLACK), (87.5, 42.6, BLACK), (87.5, 14.9, GOLD), (87.35, 14.3, GOLD),
           (87.0, 14.1, BLACK), (86.4, 14.4, HOT), (86.4, 21.4, BLACK), (84.0, 21.4, LEAF), (83.8, 20.7, LEAF), (83.2, 20.7, LEAF), (83.0, 21.2, BLACK),
                             (80.4, 21.0, LEAF), (80.2, 20.2, LEAF), (79.6, 20.2, LEAF), (79.4, 20.8, BLACK), (76.4, 20.6, GOLD), (76.0, 19.8, GOLD),
                             (75.2, 19.7, BLACK), (70.8, 19.7, BLACK)], 48, 0.4)  # fmt: skip
    floor = Round([(87.5, 24.6), (87.5, 14.6)], DEGREE, (1, 0), smooth=False)
    for i in range(48):
        slab(hull, (1.05, 0.6, 2.6), floor.frame(7.6, 7.5 * i, 0.1), HOT if i % 2 else GOLD, 0.45)
    # Rings of the lens, on six slender spokes
    for z, r, wide in ((82.0, 13.2, 0.9), (79.2, 8.6, 0.7), (77.9, 4.9, 0.5)):
        ringed(hull, move(0, 0, z), [(-0.5, r - wide, GOLD), (-0.5, r, GOLD), (0, r + 0.25, GOLD, 0.2), (0.5, r, GOLD), (0.5, r - wide, GOLD),
               (-0.5, r - wide, GOLD)], 32, 0.6)  # fmt: skip
    for k in range(6):
        t = math.radians(60 * k + 30)
        d = vec(math.sin(t), math.cos(t), 0)
        pipe(hull, [d * 20.8 + FRONT * 83.4, d * 13.2 + FRONT * 82.0, d * 8.6 + FRONT * 79.2, d * 4.8 + FRONT * 77.9], 0.24, 8, GOLD)


def eye(model):
    """A lens as deep as a well: dark glass with a spark in the middle and rings of light around it."""
    lens = model.part("eye")
    ringed(lens, np.eye(4), [(71.2, 19.6, ENGINE, 0, 0.35), (72.6, 16.5, ENGINE, 0, 0.35), (73.6, 13.6, LENS, 0, 0.3), (74.6, 10.8, ENGINE, 0, 0.3),
           (75.0, 9.4, ENGINE, 0, 0.35), (75.2, 8.8, LENS), (76.0, 5.6, ENGINE, 0, 0.22),
                             (76.15, 5.0, ENGINE, 0, 0.3), (76.25, 4.6, LENS), (76.7, 2.2, ENGINE, 0, 0.45), (76.85, 1.5, ENGINE, 0, 1),
                             (76.95, 0.8, ENGINE, 0, 1), (77.0, 0, ENGINE, 0, 1)], 48)  # fmt: skip


IRIS = 8
IRIS_TURN = -48.1  # degrees about the pivot that open it: BLADE_TURN in src/view/rigs/crown.ts
HINGE = vec(0, 27, 0)


class IrisBlade(Surface):
    """A blade of the iris: a is the angle in degrees along its arc, from the tip near the middle to the
    root on the hinge, b the distance from the inner edge. The arc is a part of the rim of the open
    eye, turned back about the hinge: open, the blades vanish under the collar."""

    eps = (0.05, 0.01)
    inner = 24.6
    tip, root = -26.0, 73.0

    def __init__(self):
        self.centre = HINGE - (rotate("z", -IRIS_TURN) @ np.append(HINGE, 1))[:3]
        self.start = math.degrees(math.atan2(-self.centre[1], -self.centre[0]))

    def wide(self, a):
        """From edge to edge: a sickle."""
        x = np.clip((np.asarray(a, float) - self.tip) / 55, 0, 1)
        return 1.6 + 6.5 * np.sin(x * math.pi / 2) ** 0.8

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        t = np.radians(self.start - a)
        # It climbs towards its root, so that each one lies over the next.
        return self.centre + np.stack([np.cos(t) * (self.inner + b), np.sin(t) * (self.inner + b), 89.35 + 0.025 * (a - 24)], -1)



def iris_blade(geo):
    """The blade at the angle 0, shut. This is what the camera sees from closest of all."""
    skin = IrisBlade()
    rows, across = np.linspace(skin.tip, skin.root, 23), np.linspace(0, 1, 5)
    # Wires with a level back: here the camera looks straight at them, and nothing shines from the side.
    wire = lambda path, wide, high, **more: thread(geo, skin, path, wide, high, LEAF, 0.65, flat=0.6, **more)  # noqa: E731
    with polished(geo, (GOLD, LEAF, BLACK), 6.0):
        grid = [skin.points(a, across * skin.wide(a)) for a in rows]
        curved(geo, grid, 0.09 + 0.16 * across, FRONT, BLACK, tone=0.35)
        edge = np.linspace(skin.tip + 1, skin.root, 30)
        swell = np.clip(np.linspace(0.45, 1.6, 30), 0, 1)
        wire([(a, 0.44) for a in edge], 0.52, 0.17, scale=np.stack([swell, 0.6 + 0.4 * swell], -1))
        # A second line, and a scale between them
        wire([(a, 1.85) for a in np.linspace(skin.tip + 12, skin.root - 4, 24)], 0.15, 0.07)
        for i, a in enumerate(np.arange(skin.tip + 14, skin.root - 6, 3.0)):
            wire([(a, 1.82), (a, 1.05 if i % 5 == 0 else 1.42)], 0.14, 0.06)
        wire([(a, float(skin.wide(a)) - 0.5) for a in np.linspace(skin.tip + 30, skin.root - 3, 18)], 0.15, 0.07)
        # Scrollwork over the broad part
        per = math.radians(1) * (skin.inner + 4)
        for a, b, size, turn, kind, flip in ((34, 4.6, 8.4, 4, "s", False), (14.0, 4.0, 5.6, 184, "f", False), (53, 4.7, 6.2, 4, "f", True),
                                             (24, 5.5, 3.0, 40, "f", True), (43, 3.6, 3.0, 215, "f", True)):  # fmt: skip
            line = coil(kind, 32 if kind == "s" else 20, 1.5) * size * (1, -1 if flip else 1)
            c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
            t = np.abs(np.linspace(-1, 1, len(line))) if kind == "s" else np.linspace(0, 1, len(line))
            wire([(a + (x * c - y * s) / per, b + x * s + y * c) for x, y in line], 0.20, 0.09, scale=1.2 - 0.7 * t**1.5)
        jewel(geo, skin.frame(65.8, 2.6), 0.6, 0.0, sides=8, high=0.5)
        beads(geo, skin, [(a, 7.0) for a in (58, 63, 68)], 0.22, LEAF)
    # Light of the eye that leaks out between the blades
    leak = np.linspace(skin.tip + 16, skin.root - 6, 20)
    ray(geo, skin, [(a, 0.07) for a in leak], 0.11, np.interp(leak, (skin.tip + 16, 0, 25, skin.root - 6), (0.10, 0.32, 0.16, 0.06)), 0.02)


def iris(model):
    """Eight blades that slide over each other like those of a camera. A pinhole of light stays in the
    middle."""
    iris_blade(model.part("iris_1"))
    model.pivot("iris_1", HINGE + FRONT * 90.35)
    six(model, "iris", start=0, count=IRIS)


# --- arms and generators ----------------------------------------------------------------------

ORB = vec(0, 205, 34)
STEM = unit(vec(0, 1, -0.30))  # the way an arm grows


def arm(geo, rng):
    """A spire like a gable of a cathedral: two flying struts that meet under the bud, a spine with tall
    windows between them, and a statue at its foot that looks at whoever comes."""
    with polished(geo):
        for s in (1, -1):
            path = curve([(s * 40, 149, 60), (s * 26, 160, 58), (s * 12, 172, 51), (s * 4.6, 183, 43)], 7)
            slim = np.linspace(1, 0.62, 7)
            bar(geo, path, (0, 0.05, 1), 6.4, 3.4, BLACK, 0.45, base=-3.4, taper=slim)
            for z in (3.4, -3.4):
                bar(geo, path + vec(0, 0, z) * slim[:, None], (0, 0, 1 if z > 0 else -1), 2.2, 1.1, GOLD, base=-0.4, taper=slim)
            inner = path[1:5] * vec(1, 0.985, 1)
            for i, p in enumerate(inner):  # tracery between strut and spine
                top = vec(s * (6.6 - i * 0.7), p[1] + 9.5 - i, p[2] - 3.2)
                middle = vec(p[0] * 0.55, (p[1] + top[1]) / 2 + 3.4 - i, (p[2] + top[2]) / 2 + 0.6)
                sweep(geo, curve([p, middle, top], 5), (0, 0, 1), [(-0.7, -0.6, 0), (-0.7, 0.3, 0.2), (0, 0.9, 0.3), (0.7, 0.3, 0.2), (0.7, -0.6, 0)], GOLD,
                      0.5, scale=1 - 0.12 * i, back=GOLD)  # fmt: skip
            rose = look((s * 17.5, 155.8, 59.0), FRONT)
            band(geo, rose, 4.7, 1.8, 0.8, 18, GOLD)
            vanes(geo, rose, 1.2, 4.1, 7, 1.1, (90, 90), 0.5, GOLD, 0.5, 3)
            jewel(geo, matrix(rose[:3, 3], rose[:3, 0], FRONT, rose[:3, 1]), 0.95, 0.35)
        count = 9
        spine = curve([(0, 148, 64), (0, 161, 60.4), (0, 174, 51.4), (0, 186.4, 41.8)], count)
        wide, deep = np.linspace(8.6, 4.6, count), np.linspace(9.0, 4.4, count)
        along = unit(np.gradient(spine, axis=0))
        out = unit(np.cross(along, vec(1, 0, 0)))
        out = out * np.sign(out[:, 2:3])
        corners = ((-1, 0.45), (-0.55, 1), (0.55, 1), (1, 0.45), (1, -0.45), (0.55, -1), (-0.55, -1), (-1, -0.45))
        ring = lambda i, grow=0.0, slide=0.0: [spine[i] + along[i] * slide + vec(x * (wide[i] + grow), 0, 0) + out[i] * y * (deep[i] + grow) for x, y in corners]  # noqa: E731
        loft(geo, [ring(i) for i in range(count)], BLACK, 0.4)
        for i, high in ((1, 1.2), (3, 1.0), (5, 0.9)):  # cornices around it
            loft(geo, [ring(i, -0.3, -high * 1.1), ring(i, 0.45, -high * 0.8), ring(i, 0.75, -high * 0.2), ring(i, 0.75, high * 0.25),
                 ring(i, 0.2, high * 0.5), ring(i, -0.3, high * 0.55)], GOLD, 0.55)  # fmt: skip
        for s in (1, -1):
            edge = np.array([p + n * d * s for p, n, d in zip(spine, out, deep)])
            for x in (-0.55, 0.55):
                bar(geo, edge + vec(1, 0, 0) * (x * wide)[:, None], out * s, 1.3, 0.6, GOLD, base=-0.4)
            for i in (1, 3, 5):
                p, q = edge[i], edge[i + 2]
                f = Face([p - vec(3, 0, 0), p + vec(3, 0, 0), q + vec(3, 0, 0), q - vec(3, 0, 0)], out[i + 1] * s, UP)
                high = float(np.linalg.norm(q - p))
                lancet(geo, f, -high / 2 + 1.3, 0, high - 3.0, 2.6 - 0.22 * i, 0.30 + 0.04 * i, lift=1.0, frame=GOLD, proud=0.5, deep=0.25)
            foot = Face([(s * 8.5, 150, 57), (s * 8.5, 150, 69), (s * 7.4, 164, 63), (s * 7.4, 164, 54)], (s, 0, 0), UP)
            arcade(geo, foot, rng, -3.4, -4.2, 4.2, 5.6, 2.1, 1.0, 0.8, (0.1, 0.35), deep=0.7)
        for s in (1, -1):  # cables that feed the bud
            pipe(geo, curve([(s * 7.5, 150, 53), (s * 9.0, 163, 48), (s * 7.0, 176, 41), (s * 3.6, 184.6, 38.5)], 7), 0.62, 8, RUBBER)
        herald(geo, matrix(vec(0, 158.2, 76.6), vec(1, 0, 0), vec(0, 1, 0), FRONT), 14.0, GOLD)
        # Cup that holds the bud: finished when it is gone
        m = look(ORB, STEM, FRONT)
        ringed(geo, m, [(-25.5, 3.6, BLACK), (-23.6, 4.2, GOLD, 0.2), (-23.1, 5.3, GOLD), (-22.4, 5.8, GOLD), (-21.8, 5.3, BLACK, 0.2), (-21.4, 4.8, BLACK),
               (-20.2, 5.6, GOLD), (-19.5, 7.1, GOLD), (-18.9, 7.6, GOLD),
                        (-18.3, 7.3, BLACK, 0.2), (-18.0, 6.9, BLACK), (-16.8, 8.7, GOLD), (-16.0, 9.9, GOLD), (-15.2, 10.35, GOLD), (-14.4, 10.1, GOLD),
                        (-14.1, 9.5, HOT, 0.2), (-15.6, 7.6, RUBBER), (-17.0, 5.0, STRIP, 0, 0.15),
                        (-16.8, 0, STRIP, 0, 0.5)], 20, 0.5)  # fmt: skip
        for k in range(6):
            t = math.radians(60 * k + 30)
            d, up = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t), m[:3, 2]
            z = unit(d * 0.62 + up * 0.78)
            y = unit(d - z * np.dot(d, z))
            leaf(geo, matrix(m[:3, 3] + d * 5.6 - up * 22.2, np.cross(y, z), y, z), 6.8, 4.2, 0.35, 1.25, LEAF if k % 2 else GOLD)


def generator(model):
    """The orb in the bud: caught light in a globe of golden hoops, as astronomers have them."""
    geo = model.part("generator_1")
    m = look(ORB, STEM, FRONT)
    with polished(geo):
        ball(geo, ORB, 13.0, HEART, 1.0, 20, 11)
        ringed(geo, m, [(-14.8, 6.4, BLACK), (-14.4, 8.6, GOLD, 0.2), (-13.6, 9.2, GOLD), (-12.8, 9.0, BLACK, 0.2), (-12.2, 8.2, GOLD), (-11.6, 8.0, GOLD),
               (-11.2, 7.0, RUBBER), (-12.4, 4.6, GOLD)], 24, 0.5)  # fmt: skip
        for turn in (0, 60, 120):
            band(geo, m @ rotate("z", turn) @ rotate("x", 90), 14.6, 1.8, 1.0, 20, GOLD)
        band(geo, m, 15.1, 2.8, 1.3, 26)
        for z in (-7.4, 7.4):
            band(geo, m @ move(0, 0, z), 13.2, 1.1, 0.8, 20, GOLD)
        band(geo, m @ rotate("x", 27), 13.9, 0.7, 0.6, 20)
        for k in range(6):
            t = math.radians(60 * k + 30)
            p = m @ vec(math.cos(t) * 14.9, math.sin(t) * 14.9, 0, 1)
            y = unit(p[:3] - ORB)
            jewel(geo, matrix(p[:3], np.cross(y, STEM), y, STEM), 1.35, 1.0, sides=7, squash=(1, 1.25))
        for k in range(4):  # claws that hold the globe
            t = math.radians(90 * k + 45)
            d = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
            tongue(geo, matrix(ORB + d * 9.6 - STEM * 12.4, np.cross(STEM, d), -d, STEM), 13.5, 2.6, 1.5, 0.0, -0.34, LEAF, 0.6, 9)
        finial(geo, m @ move(0, 0, 13.6), 10.5, 2.5, GOLD)
    model.pivot("generator_1", ORB)

    petal = model.part("guard_1_a")
    skin = Geo()
    with polished(skin, reach=70.0):
        bud_petal(skin)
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


BUD = [(-13.5, 9.8), (-8, 15.4), (0, 18.4), (8, 17.4), (16, 12.6), (24, 7.2), (33, 3.4), (45, 0.7)]


def bud_petal(geo):
    """One of four petals, around the stem as z axis. Shut they are the bud on the point of the crown:
    each one winds a little and lies over the edge of the next. Open they are a flower of light."""
    P = Swirl(BUD, DEGREE, (0, 1), lambda a: 0.0)
    ends = P.along(-13.4), P.along(44.6)
    P.turn = lambda a: 30.0 * np.clip((np.asarray(a, float) - ends[0]) / (ends[1] - ends[0]), 0, 1) ** 1.6
    size = lambda a: np.clip(P.zr(a)[:, 1] / 18.4, 0, 1)  # noqa: E731
    low, high = -43.6, 50.0

    def lift(a, b):
        """Lying over the next petal on one side, and a soft fold in the middle."""
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        over = np.clip((b - 24) / 18, 0, 1)
        return size(a) * (1.5 * over * over * (3 - 2 * over) + 1.0 * np.exp(-((b / 13) ** 2)) - 0.2)

    zs = (-13.4, -11.4, -8.6, -5.2, -1.5, 2.5, 6.5, 10.5, 14.5, 19, 24, 29.5, 36, 44.6)
    across = np.array((low, -26, -12, 0, 12, 26, 36, high))
    grid = []
    for z in zs:
        a = np.full(len(across), P.along(z))
        p, n = P.at(a, across)
        grid.append(p + n * lift(a, across)[:, None])
    thick = np.interp(zs, (-13, 10, 30, 45), (1.3, 1.2, 0.6, 0.25))[:, None] * np.ones(len(across))
    curved(geo, grid, thick, P.at(P.along(0), 0)[1][0], BLACK, LEAF, GOLD, 0.45, paint=lambda i: BLACK if zs[i] < 29 else GOLD)
    line = lambda z0, z1, b, count: [(P.along(z), b) for z in np.linspace(z0, z1, count)]  # noqa: E731
    slim = np.clip(np.linspace(1.15, 0.2, 14), 0, 1)
    p, n = raised(P, line(-12.6, 40, 0, 14), lift)
    sweep(geo, p, n, [(-1.0, -0.3, 0), (-0.8, 0.35, 0.2), (0, 1.0, 0.3), (0.8, 0.35, 0.2), (1.0, -0.3, 0)], GOLD, 0.6, scale=slim)
    p, n = raised(P, line(-12.8, 40, high - 2.2, 14), lift)
    sweep(geo, p, n, [(-0.8, -0.3, 0), (-0.6, 0.4, 0.2), (0.6, 0.4, 0.2), (0.8, -0.3, 0)], GOLD, 0.6, scale=slim)
    thread(geo, P, line(-12.8, 30, low + 2.5, 12), 0.8, 0.4, GOLD, lift=lift, scale=slim[:12])
    for b in (-21, 21):
        for z, long, wide in ((-9.2, 7.4, 2.2), (-0.4, 8.2, 2.3), (9.4, 6.6, 1.6)):
            lancet(geo, P, P.along(z), b, long, wide, 0.42 - 0.015 * abs(z), lift=lift, frame=GOLD, proud=0.62, deep=0.18, bend=True)
        for z, long in ((-6.0, 7.0), (4.5, 7.4)):
            for s in (1, -1):
                b2 = b + s * math.degrees(1.25 / float(P.zr(P.along(z))[0, 1]))
                scroll(geo, P, P.along(z), b2, long, s * 9, "f", s < 0, 0.36, 0.24, count=11, lift=lift)


# --- the shells -------------------------------------------------------------------------------

HALF = 66.4  # metres of half a shell at the radius of its surface: a slot of 10 m stays between two


def shell_half(a):
    """Half width of a shell: straight sides, and a pointed arch behind."""
    x = np.clip((np.asarray(a, float) - 142) / (SHELL.length - 142), 0, 1)
    return HALF * (1 - x**1.9) + 3.5 * x


def chapel(geo, rng, a, b, high, wide):
    """Three tall windows under a gable, in a niche of the wall."""
    S = SHELL
    where = chart(S, a, b)
    x, y = np.array((-1.6, -1.6, 0.70 * high, 0.92 * high, 1.13 * high, 0.92 * high, 0.70 * high)), np.array((-0.5, 0.5, 0.5, 0.30, 0, -0.30, -0.5)) * wide
    plate(geo, S, where(x, y), [(0, -1.0, 0), (0, 1.2, 0.2), (0.6, 1.6, 0.4), (1.5, 1.4, 0), (1.7, 0.4, 0)], BLACK, da=9, db=8, tone=0.3)
    for s, tall in ((-0.29, 0.74), (0, 0.98), (0.29, 0.74)):
        p = where(0.4, s * wide)
        minster(geo, S, rng, p[0], p[1], high * tall, wide * 0.24, 1, 3.2, lift=0.42, share=0.8, proud=0.9)
    p, n = raised(S, where(x[1:], y[1:]), 1.4)
    sweep(geo, p, n, [(-0.7, -0.6, 0), (-0.7, 0.3, 0.2), (0, 0.95, 0.3), (0.7, 0.3, 0.2), (0.7, -0.6, 0)], GOLD, 0.55)
    tip = S.frame(*where(high * 1.13, 0.0), 1.4)
    finial(geo, matrix(tip[:3, 3], tip[:3, 0], tip[:3, 1], tip[:3, 2]), 6.5, 1.1, GOLD, 5)


def shell(geo, rng):
    """One sixth of the barrel: a shield of overlapping black lames, with the galleries and chapels of a
    city between them. Gilded inside; its thick edges hold rooms."""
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
    loft(geo, [np.concatenate([o, i[::-1]]) for o, i in zip(outer, inner)], codes=[MACHINERY] * 8 + [BLACK] + [GOLD] * 8 + [BLACK], tone=0.42,
         ends=(True, True))  # fmt: skip

    # Outside: rows of lames on either side of a keel, and what people built between them
    def course(a0, a1, count, first=8.0, point=0.0, rise=1.3, wire=0.6):
        for s in (1, -1):
            edges = np.linspace(first, float(shell_half(a1 - point * 0.7)) - 3.4, count + 1)
            low = np.linspace(first, float(shell_half(a0)) - 3.4, count + 1)
            for i in range(count):
                b0, b1 = sorted((s * (edges[i] * 0.75 + low[i] * 0.25 + 0.3), s * (edges[i + 1] * 0.75 + low[i + 1] * 0.25 - 0.3)))
                lame(geo, S, a0, a1, b0, b1, rise, 0.5, point, tone=0.34 + 0.2 * float(rng.random()), wire=wire)

    course(3.5, 18, 2, rise=0.7, wire=0)
    course(35.5, 52, 3, rise=1.4, wire=0)
    course(50.5, 66, 3, rise=1.4, wire=0)
    course(72.5, 88, 2, rise=1.4)
    course(121, 138, 2, rise=1.4, wire=0)
    for a0, a1, count, point in ((144, 165, 3, 8), (159, 184, 2, 10), (177, 205, 2, 11)):
        course(a0, a1, count, 7.0, point, 1.7)
    for s in (1, -1):
        b0, b1 = sorted((s * 8.5, s * (HALF - 4)))
        arcade(geo, S, rng, 21.5, b0, b1, 10.4, 6.4, 1.0, 0.62)
        for a, high in ((19.6, 1.3), (35.0, 1.6)):  # sill and cornice
            trim(geo, S, [(a, b0), (a, b1)], 2.2, high, GOLD, base=-1, step=19)
        plate(geo, S, [(89.5, b0), (119.5, b0), (119.5, b1), (89.5, b1)], [(0, -1.4, 0), (0, -0.2, 0.5), (0.5, 0.2, 0.6)], BLACK, db=9, da=15, tone=0.3)
        for b, high, wide in ((34.5, 19, 13.5), (52.0, 19, 13.5)):
            chapel(geo, rng, 91.5, s * b, high, wide)
        for a, turn in ((93.5, 150), (115.5, 30)):  # tendrils around the sign
            scroll(geo, S, a, s * 13.0, 13.5, s * turn, "f", (s > 0) == (turn > 90), 0.6, 0.45, GOLD, count=11, lift=0.2)
    # Golden borders
    border = [(a, float(shell_half(a))) for a in rows]
    trim(geo, S, [*border, *[(a, -b) for a, b in border[::-1]]], 4.6, 2.8, GOLD, base=-2.0)
    trim(geo, S, [(1.6, -HALF + 2), (1.6, HALF - 2)], 3.8, 2.8, GOLD, base=-2, step=22)
    studs(geo, S, [(a, s * float(shell_half(a))) for a in np.arange(12, end - 12, 21.0) for s in (1, -1)], 1.0, 3.7, LEAF)
    for a in (68.8, 140.8):
        for s in (1, -1):
            trim(geo, S, [(a, s * 7), (a, s * (HALF - 3))], 3.6, 2.6, GOLD, base=-2, step=20)
            ray(geo, S, [(a + 2.7, s * b) for b in np.linspace(11, HALF - 6, 5)], 0.75, 0.5, 1.0)
    # Keel, with hooks along its ridge and light in the hollows beside it
    for a0, a1 in ((3, 76), (133, end - 3)):
        line = np.linspace(a0, a1, 5)
        trim(geo, S, [(a, 0) for a in line[::2]], 11.0, 3.4, BLACK, 0.4, base=-2, bevel=2.0)
        trim(geo, S, [(a, 0) for a in line], 4.4, 5.4, GOLD, base=2.0)
        for s in (1, -1):
            ray(geo, S, [(a, s * 6.6) for a in line[:-1] + 2.5], 0.75, 0.55, 1.7)
        p, n = S.at(np.linspace(a0 + 6, a1 - 12, 5), np.zeros(5))
        crockets(geo, p + n * 4.6, n, 3.6, GOLD, 3)
    # The sign in the middle of the shield
    emblem(geo, S.frame(104.5, 0, 0.6) @ UPRIGHT, 17.5, 12, 0.7, 0.6)

    # Inside: gold leaf in coffers between ribs. It throws the light of the heart back.
    I = Round([(p[4][2], float(np.hypot(p[4][0], p[4][1]))) for p in inner], 110, (0, -1), smooth=False)
    width = lambda a: float(np.interp(a, I.s, [float(shell_half(r)) * 110 / 140 for r in rows]))  # noqa: E731
    cuts = [2, 38, 80, 122, 162]
    for a0, a1 in zip(cuts, cuts[1:]):
        for k in range(3):
            u0, u1 = (k / 3 * 2 - 1), ((k + 1) / 3 * 2 - 1)
            w0, w1 = width(a0) - 3, width(a1) - 3
            plate(geo, I, [(a0 + 0.8, u0 * w0 + 0.7), (a1 - 0.8, u0 * w1 + 0.7), (a1 - 0.8, u1 * w1 - 0.7), (a0 + 0.8, u1 * w0 - 0.7)],
                  [(0, -1, 0), (0, 0.9, 0.6), (2.0, 1.2, 0.3), (3.0, 0.2, 0)], LEAF, tone=tone(rng), db=12)  # fmt: skip
            beads(geo, I, [((a0 + a1) / 2, (u0 + u1) / 2 * (w0 + w1) / 2)], 3.0, GOLD, sides=6, high=0.6, lift=0.1)
        trim(geo, I, [(a1, -width(a1) + 2), (a1, width(a1) - 2)], 3.4, 3.8, BLACK, base=-1, step=14)

    # The thick edges on both sides: decks between ribs
    for s in (1, -1):
        for i in range(7):
            o0, o1 = outer[i][8 if s > 0 else 0], outer[i + 1][8 if s > 0 else 0]
            n0, n1 = inner[i][8 if s > 0 else 0], inner[i + 1][8 if s > 0 else 0]
            f = Face([o0, o1, n1, n0], vec(s, 0, 0), vec(0, 1, 0))
            long, deep = np.max(np.abs([p[1] for p in f.outline])) * 2, np.max(np.abs([p[0] for p in f.outline])) * 2
            a, y = -deep * 0.10, min(6.2, deep * 0.26)
            plate(geo, f, [(a - y, -long / 2 + 2.4), (a + y, -long / 2 + 2.4), (a + y, long / 2 - 2.4), (a - y, long / 2 - 2.4)],
                  [(0, -0.4, 0), (0, 0.9, 0.5), (1.0, 0.9, 0.2), (1.2, 0.1, 0)], BLACK, fill_code=LENS, tone=0.35)  # fmt: skip
            panes(geo, f, rng, np.arange(a - y + 2.4, a + y - 1.8, 2.9), np.arange(-long / 2 + 4.8, long / 2 - 4.0, 2.6), (1.8, 1.5), 0.2, 0.55, patch=2.6)
            if i % 2 == 0:
                middle, inward = (o0 + n0) / 2, unit(n0 - o0)
                size = float(np.linalg.norm(n0 - o0))
                bar(geo, [middle - inward * size * 0.46, middle + inward * size * 0.46], f.normal, 2.8, 2.2, GOLD, base=-0.5)


# --- the lantern around the heart ----------------------------------------------------------------


def lantern(hull):
    """What carries the load behind the shells: ribs from the back of the disc to the stern, hoops around
    them, and the pipes that feed the gun."""
    with polished(hull):
        for k in range(12):
            t = math.radians(30 * k + 15)
            d, w = vec(math.sin(t), math.cos(t), 0), vec(math.cos(t), -math.sin(t), 0)
            profile = curve([(50, 0, 26), (62, 0, 4), (69.5, 0, -28), (71, 0, -58), (69.5, 0, -92), (63, 0, -132), (56, 0, -174)], 10)
            path = np.array([d * p[0] + FRONT * p[2] for p in profile])
            slope = unit(np.gradient(path, axis=0))
            out = unit(np.cross(w, slope))
            out = out * np.sign(np.sum(out * d, -1, keepdims=True))
            bar(hull, path, out, 2.8, 2.6, GOLD if k % 2 else LEAF, 0.6, base=-2.0, taper=1 + 0.5 * np.abs(np.linspace(-1, 1, 10)) ** 2)
            ringed(hull, look(path[-1] - slope[-1] * 4.0, slope[-1]), [(-4, 5.4, BLACK), (0.2, 5.6, GOLD, 0.2), (1.4, 5.0, GOLD), (1.6, 3.8, BLACK),
                   (3.0, 3.4, GOLD), (3.6, 2.0, GOLD)], 12, 0.5)  # fmt: skip
            for i in (3, 6):  # clasps
                ringed(hull, look(path[i], slope[i]), [(-2.6, 2.9, GOLD), (-1.8, 3.8, GOLD, 0.2), (-0.8, 3.2, BLACK), (0.8, 3.2, GOLD), (1.8, 3.8, GOLD, 0.2),
                       (2.6, 2.9, GOLD)], 10, 0.5)  # fmt: skip
            if k % 2:
                pipe(hull, curve([d * r + FRONT * z for r, z in ((62, 34), (84, 8), (89, -40), (88, -96), (80, -140), (72, -168))], 11), 1.5, 8, RUBBER)
                for z in (-8, -52, -100):
                    r = float(np.interp(-z, (-8, 40, 96, 140), (84, 89, 88, 80)))
                    ringed(hull, look(d * r + FRONT * z, FRONT), [(-2.4, 1.4, GOLD), (-1.8, 2.4, GOLD), (1.8, 2.4, GOLD), (2.4, 1.4, GOLD)], 10, 0.5)
        for z, r in ((-28, 73.2), (-92, 73.2)):
            band(hull, move(0, 0, z), r, 2.2, 1.6, 48, GOLD)


def orbits(model):
    """Rings of an orrery, that turn about the heart. Each one carries a stone."""
    for i, (radius, wide, deep) in enumerate(((62.5, 3.4, 2.0), (56.0, 2.8, 1.8), (50.0, 2.2, 1.6))):
        geo = model.part(f"orbit_{i + 1}")
        c = move(*HEART_AT)
        w, r = wide / 2, radius
        with polished(geo):
            ringed(geo, c, [(-w, r - deep, GOLD), (-w * 0.9, r, GOLD, 0.2), (-w * 0.45, r - 0.1, BLACK), (-w * 0.4, r - 0.45, BLACK),
                   (w * 0.4, r - 0.45, BLACK), (w * 0.45, r - 0.1, GOLD), (w * 0.9, r, GOLD, 0.2),
                            (w, r - deep, LEAF), (-w, r - deep, LEAF)], 36, 0.6)  # fmt: skip
            for k in range(12):  # degrees, as on the scale of an instrument
                m = c @ rotate("z", 30 * k) @ move(radius - 0.35, 0, 0)
                great = k % 3 == 0
                slab(geo, (1.3 if great else 0.5, 0.45, w * (1.7 if great else 0.7)), m, GOLD, 0.6)
            for turn, size in ((90, 3.6 - 0.5 * i), (270, 2.4)):
                p = (c @ rotate("z", turn) @ vec(radius - deep / 2, 0, 0, 1))[:3]
                ball(geo, p, size, LEAF if size < 3 else BLACK, 0, 14, 8)
                way = look(p, (c @ rotate("z", turn))[:3, 1])
                band(geo, way, size + 0.9, 1.0, 0.8, 16)
                band(geo, way @ rotate("x", 90), size + 0.7, 0.8, 0.6, 16, GOLD)
        model.pivot(f"orbit_{i + 1}", HEART_AT)


def throat(hull):
    """Breech of the great gun: a horn of rings that opens towards the heart, with blades in its mouth."""
    with polished(hull):
        ringed(hull, np.eye(4), [(24, 52, MACHINERY), (18, 49, GOLD, 0.2), (17, 50, GOLD), (15.6, 50.2, GOLD), (14.6, 49, BLACK, 0.2), (13, 47, BLACK),
               (10, 42, GOLD), (9.2, 42.4, GOLD, 0.2), (8, 41.4, BLACK), (5, 38, GOLD),
                                 (4.2, 39.2, GOLD, 0.2), (2.4, 39.2, GOLD), (1.4, 38, BLACK, 0.2), (-1, 34, GOLD), (-3, 34.6, LEAF), (-4.8, 34.6, LEAF),
                                 (-6, 33.4, LEAF), (-5.4, 32, LEAF), (0, 27, LEAF), (3, 24, GOLD),
                                 (3.4, 23, HOT), (9, 20, HOT), (15, 16.5, HOT), (20, 14, ENGINE, 0, 0.5), (22, 0, ENGINE, 0, 1)], 40, 0.5)  # fmt: skip
        for k in range(12):
            t = math.radians(30 * k)
            d = vec(math.sin(t), math.cos(t), 0)
            # Claws around the mouth, and ribs down its throat
            tongue(hull, look(d * 34.0 - FRONT * 3.4, unit(d * 0.25 - FRONT), d), 13, 5.2, 2.4, 0.0, 0.22, GOLD if k % 2 else BLACK, 0.5, 5)
            if k % 2:
                sweep(hull, [d * 31.4 - FRONT * 4.6, d * 26.6 + FRONT * 0.4, d * 20.6 + FRONT * 7.6, d * 17 + FRONT * 14], -d - FRONT,
                      [(-0.8, -1, 0), (0, 1.2, 0.2), (0.8, -1, 0)], GOLD, 0.6)  # fmt: skip
                pipe(hull, curve([d * 47 + FRONT * 12.5, d * 46 + FRONT * 4, d * 39 + FRONT * 1], 5), 0.9, 8, HOT)


def spire(hull):
    """What feeds the heart from behind: a needle in the middle of the gilded dish."""
    with polished(hull):
        # The point stays a little open: a solid that is not closed may end up inside out.
        ringed(hull, np.eye(4), [(-173.4, 27.5, GOLD), (-171.6, 27.4, GOLD, 0.2), (-170.0, 26.4, GOLD), (-168.6, 23.8, BLACK, 0.2), (-174.0, 20.0, BLACK),
               (-176, 16.0, STRIP, 0, 0.3), (-175.4, 13.4, STRIP, 0, 0.6), (-175.0, 11.0, BLACK),
                                 (-168.0, 9.6, GOLD), (-167.2, 10.6, GOLD, 0.2), (-166, 10.4, BLACK), (-158.0, 7.4, GOLD), (-156.8, 8.4, GOLD, 0.2),
                                 (-155, 8.2, GOLD), (-153.6, 6.6, BLACK), (-146, 5.2, GOLD), (-145, 6.0, GOLD, 0.2),
                                 (-143.6, 4.6, LEAF), (-138.0, 3.2, LEAF), (-124.0, 0.02, LEAF)], 32, 0.45)  # fmt: skip
        for k in range(8):  # leaves around its foot, claws around the point
            m = rotate("z", 45 * k)
            leaf(hull, m @ look((0, 17.6, -175.4), (0, 0.42, 1), (0, 1, -0.42)), 19, 10.5, 0.6, 0.95, GOLD if k % 2 else LEAF, rows=6)
            if k % 2:
                tongue(hull, m @ look((0, 9.4, -164), (0, 0.10, 1), (0, 1, 0)), 27, 2.6, 1.8, 0.0, 0.26, GOLD, 0.6, 8)


# --- stern --------------------------------------------------------------------------------------


def stern_sector(geo, rng):
    """The keep behind the heart: a gilded dish in front, a cathedral with chapels and galleries behind,
    and buttresses in line with the slots between the shells, on which stone queens stand guard."""
    S = STERN
    bed = Round([(z, r - 1.5) for z, r in S.profile], S.ref, (0, 1))
    w = math.radians(30) * S.ref
    plate(geo, bed, [(0, -w), (bed.length, -w), (bed.length, w), (0, w)], [(0, -6.0, 0), (0, 0, 0)], MACHINERY, da=18, db=12.5)
    dish_bed = Round([(z - 1.4, r) for z, r in DISH.profile], DEGREE, (1, -0.2))
    plate(geo, dish_bed, [(0, -30), (dish_bed.length, -30), (dish_bed.length, 30), (0, 30)], [(0, -3, 0), (0, 0, 0)], MACHINERY, da=24, db=10)
    for a0, a1, n in ((0.8, 22.5, 4), (23.5, 45, 2), (46, DISH.length - 0.5, 1)):
        for k in range(n):
            b0, b1 = -30 + 60 * k / n, -30 + 60 * (k + 1) / n
            plate(geo, DISH, [(a0, b0 + 0.4), (a1, b0 + 0.6), (a1, b1 - 0.6), (a0, b1 - 0.4)], [(0, -1, 0), (0, 0.8, 0.6), (1.8, 1.1, 0.3), (2.8, 0.2, 0)],
                  LEAF if k % 2 == 0 else GOLD, db=10, tone=tone(rng))  # fmt: skip
    with polished(geo, (GOLD,)):
        for a, wide, high in ((2.2, 4.8, 3.4), (48, 3.8, 3.0), (76, 3.2, 2.8), (S.length - 3, 3.6, 3.6)):
            trim(geo, S, [(a, -w), (a, w)], wide, high, GOLD, base=-2, step=12.5 if a < 60 else 16.7)
        # A chapel in line with the shell before it, with galleries on both sides
        k = S.metres(25)
        plate(geo, S, [(6, -13.5 / k), (45, -13.5 / k), (45, 13.5 / k), (6, 13.5 / k)], [(0, -1.5, 0), (0, 0.3, 0.3), (0.6, 0.7, 0.5)], BLACK, da=13, db=9,
              tone=0.3)  # fmt: skip
        for b, high in ((-7.6, 25), (0, 34), (7.6, 25)):
            minster(geo, S, rng, 8.6, b / k, high, 6.6, 2, 2.9, lift=0.6, share=0.7, proud=1.1)
        for s in (1, -1):
            b0, b1 = sorted((s * 15.5 / k, s * (w - 4.6 / k)))
            arcade(geo, S, rng, 21.0, b0, b1, 11.6, 6.0, 1.3, 0.7, deep=1.4)
            for a, high in ((19.0, 1.8), (36.0, 2.2)):
                trim(geo, S, [(a, b0), (a, b1)], 2.4, high, GOLD, base=-1, step=14)
            for a0, a1, rise in ((5.5, 17.5, 0.8),):
                for i in range(2):
                    lame(geo, S, a0, a1, b0 + (b1 - b0) * i / 2 + 0.3, b0 + (b1 - b0) * (i + 1) / 2 - 0.3, rise, 0.4, tone=0.34 + 0.2 * float(rng.random()),
                         wire=0)  # fmt: skip
            plate(geo, S, [(37.6, b0), (45.6, b0), (45.6, b1), (37.6, b1)], [(0, -1.5, 0), (0, 0.8, 0.5), (0.6, 1.3, 0.6)], BLACK, db=9, tone=0.4)
        for a0, a1, count, point in ((51, 65, 4, 0), (62, 74.5, 4, 6), (79, S.length - 5.5, 3, 0)):
            k = S.metres((a0 + a1) / 2)
            edges = np.linspace(-w + 4.6 / k, w - 4.6 / k, count + 1)
            for b0, b1 in zip(edges, edges[1:]):
                lame(geo, S, a0, a1, b0 + 0.3, b1 - 0.3, 1.3, 0.4, point, tone=0.34 + 0.2 * float(rng.random()), wire=0.6 if point else 0)
                if a0 == 51:
                    minster(geo, S, rng, a0 + 1.5, (b0 + b1) / 2, 10.0, 6.0, 2, 2.3, lift=1.5, share=0.6, proud=0.6)
        # Buttress at the edge of the sector
        t = math.radians(-30)
        d, side = vec(math.sin(t), math.cos(t), 0), vec(math.cos(t), -math.sin(t), 0)
        path = curve([(97, 0, -152), (111, 0, -172), (114, 0, -192), (106, 0, -216), (88, 0, -236), (64, 0, -254), (42, 0, -272)], 15)
        path = np.array([d * p[0] + FRONT * p[2] for p in path])
        slope = unit(np.gradient(path, axis=0))
        out = unit(np.cross(side, slope))
        out = out * np.sign(np.sum(out * d, -1, keepdims=True) + 1e-9)
        bar(geo, path, out, 6.4, 1.2, BLACK, 0.4, base=-16, bevel=0.8, taper=np.concatenate([np.linspace(0.6, 1, 4), np.ones(7), np.linspace(1, 0.7, 4)]))
        bar(geo, path + out, out, 3.0, 1.7, GOLD, base=-0.6)
        crockets(geo, (path + out * 1.8)[8:13], out[8:13], 3.6, GOLD, 3)
        for s in (1, -1):
            for i in range(2, 11, 2):
                p, q = path[i] - out[i] * 5, path[i + 2] - out[i + 2] * 5
                f = Face([p + out[i] * 3, q + out[i + 2] * 3, q - out[i + 2] * 3, p - out[i] * 3], side * s, d)
                plate(geo, f, [(-3, -7.6), (3, -7.6), (3, 7.6), (-3, 7.6)], [(0, 2.6, 0), (0, 3.9, 0.4), (0.8, 3.9, 0.2), (0.9, 3.3, 0)], BLACK,
                      fill_code=LENS, tone=0.35)  # fmt: skip
                panes(geo, f, rng, (-1.1, 1.1), np.linspace(-5.8, 5.8, 6), (1.6, 1.5), 3.45, 0.6)
        # The queen on its shoulder, and pinnacles behind her
        up = unit(out[3] * 0.94 + slope[3] * -0.34)
        herald(geo, matrix(path[3] + out[3] * 2.2, np.cross(up, unit(-slope[3] - up * np.dot(-slope[3], up))), up,
               unit(-slope[3] - up * np.dot(-slope[3], up))), 19.0)  # fmt: skip
        for i, high in ((5, 15), (7, 12)):
            finial(geo, look(path[i] + out[i] * 2.2, out[i], FRONT), high, 2.2, GOLD)


def spine_core(hull, z0=-256.0, z1=-440.0, rings=(-262, -296, -338, -384, -424)):
    """The handle: a dark shaft in hoops of gold, thin where a hand would hold it."""
    zs = [z0 + 4, *(z for z in (-276, -303, -330, -360, -390, -415) if z1 < z < z0), z1]
    lathe(hull, [(z, float(np.interp(-z, (252, 276, 330, 390, 440), (27, 23, 20, 21, 25)))) for z in zs], np.eye(4), 24, MACHINERY, cap=(True, True))
    with polished(hull):
        for z in rings:
            r = SPINE_AT(z) + 1.5
            half = [(7, -9, BLACK, 0), (6.0, -1.8, GOLD, 0), (5.2, -0.3, GOLD, 0.2), (3.9, 0.1, GOLD, 0), (2.8, -0.5, BLACK, 0.2), (1.6, -0.5, RUBBER, 0.2),
                    (0.9, -1.0, RUBBER, 0)]  # fmt: skip
            fore = [(z + dz, r + dr, code, wear) for dz, dr, code, wear in half]
            aft = [(z - dz, r + dr, half[i - 1][2], wear) for i, (dz, dr, _, wear) in reversed(list(enumerate(half)))]
            ringed(hull, np.eye(4), [*fore, (z + 0.6, r - 1.0, STRIP, 0, 0.6), (z - 0.6, r - 1.0, RUBBER, 0, 0.6), *aft], 24, 0.55)
            hoop_at = Round([(z + 5.2, r - 0.4), (z + 3.2, r - 0.2)], DEGREE, (0, 1), smooth=False)
            studs(hull, hoop_at, [(1.0, 30 * i + 15) for i in range(12)], 0.9, 1.3, GOLD)


SPINE = Round([(-256, 41), (-268, 35), (-296, 31.5), (-338, 28), (-384, 30.5), (-424, 36.5), (-438, 38)], 32, (0, 1))


def SPINE_AT(z):  # noqa: N802
    return float(SPINE.zr(SPINE.along(z))[0, 1])


PANELS = ((-268, -290), (-302, -332), (-344, -378), (-390, -418))


def spine_sector(geo, rng, panels=PANELS):
    """One sixth of the handle: a golden rib between two walls of tall windows."""
    S = SPINE
    w = math.radians(30) * S.ref
    sunk = Round([(z, r - 4.0) for z, r in S.profile], S.ref, (0, 1))
    with polished(geo):
        for z0, z1 in panels:
            a0, a1 = S.along(z0), S.along(z1)
            middle, long = (a0 + a1) / 2, a1 - a0
            for s in (1, -1):
                b0, b1 = sorted((s * 4.2, s * (w - 0.7)))
                plate(geo, sunk, [(a0, b0), (a1, b0), (a1, b1), (a0, b1)], [(0, -6, 0), (0, 0.6, 0.6), (0.6, 1.1, 0.7)], BLACK, tone=tone(rng, 0.42), da=12)
                for b in (7.6, 12.8):
                    minster(geo, sunk, rng, a1 - 2.0, s * b, long * 0.80, 4.6, 2, 2.4, 180, 1.1, 0.6, frame=BLACK, proud=0.6)
            trim(geo, S, [(a, 0) for a in np.linspace(a0 - 4, a1 + 4, 3)], 5.4, 1.4, BLACK, 0.4, base=-7, bevel=1.0)
            trim(geo, S, [(a, 0) for a in np.linspace(a0 - 4, a1 + 4, 3)], 2.4, 2.9, GOLD, base=0.5)
            jewel(geo, S.frame(middle, 0, 2.3), 1.3, 0.35, GOLD, sides=6, squash=(1, 1.7))


def pommel(hull, model):
    """Main engine: a ring of fire around a black cone, in a flower of golden petals."""
    with polished(hull):
        ringed(hull, np.eye(4), [(-430, 34, BLACK), (-437, 39.4, GOLD), (-438.6, 40.8, GOLD, 0.2), (-440.4, 41.6, GOLD), (-442.4, 41.4, GOLD),
               (-444, 40.6, BLACK, 0.2), (-446, 40.0, BLACK), (-455, 37.3, GOLD), (-456.6, 37.5, GOLD, 0.2),
                                 (-458, 36.8, GOLD), (-459, 35.6, HOT, 0.2), (-457.6, 34.4, HOT), (-452, 32.8, HOT), (-446, 31.6, RUBBER)], 42,
                                 0.5)  # fmt: skip
        feathers(hull, [(-441.5, 42.0), (-447, 41.6), (-454, 39.4), (-460.5, 36.8)], 24, 0.7, BLACK, HOT, GOLD, rows=4, keel=GOLD, sharp=2.6)
        ringed(hull, np.eye(4), [(-444, 21, BLACK), (-450, 21.4, GOLD), (-451.2, 22.2, GOLD, 0.2), (-452.6, 22.2, GOLD), (-453.8, 21.4, BLACK, 0.2),
               (-456, 20.4, BLACK), (-466, 13, GOLD), (-467, 13.2, GOLD, 0.2), (-468, 12.0, BLACK),
                                 (-473, 7, GOLD), (-474.2, 7.2, GOLD, 0.2), (-475.4, 5.6, LEAF), (-478, 3.4, LEAF), (-484, 0, LEAF)], 40, 0.4)  # fmt: skip
        cone = Swirl([(-456.4, 20.6), (-466, 13.4), (-473, 7.4)], DEGREE, (-0.6, 1), lambda a: 2.6 * np.asarray(a, float))
        for k in range(12):
            thread(hull, cone, [(a, 30 * k) for a in np.linspace(0.4, cone.length - 0.4, 8)], 1.1, 0.6, GOLD, scale=np.linspace(1, 0.5, 8))
        ringed(hull, np.eye(4), [(-447.5, 32.6, ENGINE, 0, 0.35), (-449, 27, ENGINE, 0, 1), (-447.5, 20.8, ENGINE, 0, 0.35)], 48)
        vanes(hull, move(0, 0, -451.5), 20.5, 33.2, 24, 5.4, (68, 52), 1.0, GOLD, 0.22, 4)
        band(hull, move(0, 0, -454.4), 27.4, 1.4, 1.0, 48, GOLD)
    model.point("nozzle_main", (0, 0, -455), (0, 0, -1), 27)


def pod(geo, rng):
    """Engine beside the handle, on a swept pylon. Built on the right side."""
    m = move(74, 0, 0)
    shape = Round([(-322, 9.0), (-328, 14.5), (-345, 17.0), (-385, 17.0), (-408, 15.0), (-420, 13.6)], 16, (0, 1))
    lathe(geo, [(z, r - 1.0) for z, r in [tuple(shape.zr(a)[0]) for a in np.linspace(0, shape.length, 9)]], m, 24, MACHINERY, cap=(True, False))
    local = Geo()
    around = 2 * math.pi * 16
    with polished(local, (GOLD,)):
        for i, (z0, z1) in enumerate(((-329, -346), (-349, -381), (-384, -406))):
            a0, a1 = shape.along(z0), shape.along(z1)
            n = 9
            for k in range(n):
                b0, b1 = around * k / n + 0.35, around * (k + 1) / n - 0.35
                if i == 1 and k % 3:
                    plate(local, shape, [(a0, b0), (a1, b0), (a1, b1), (a0, b1)], [(0, -1, 0), (0, 0.4, 0.7), (0.4, 0.8, 0.7)], BLACK, tone=tone(rng, 0.42),
                          db=5.6)  # fmt: skip
                    minster(local, shape, rng, a1 - 2.5, (b0 + b1) / 2, 26, 4.8, 2, 2.2, 180, 0.8, 0.65, proud=0.7)
                elif i == 1:
                    lame(local, shape, a0, (a0 + a1) / 2 + 2, b0, b1, 0.9, 0.5, 5.0, 0.5, db=5.6)
                    lame(local, shape, (a0 + a1) / 2 - 3, a1, b0, b1, 0.9, 0.5, 5.0, 0.5, db=5.6)
                else:
                    lame(local, shape, a0, a1, b0, b1, 0.8, 0.4, 3.5, 0.5, db=6, wire=0.4 if i else 0)
        for z, r in ((-327.6, 15.2), (-347.5, 18.6), (-382.5, 18.6), (-407, 16.6)):
            band(local, move(0, 0, z), r, 3.4, 2.2, 18, GOLD)
        emblem(local, look((0, 0, -321.5), (0, 0, 1)), 9.0, 10, 0.6, 0.5, 20)
        ringed(local, np.eye(4), [(-406, 14.5, BLACK), (-418, 14.2, GOLD), (-419.4, 14.8, GOLD, 0.2), (-421, 14.4, GOLD), (-422, 13.4, HOT, 0.2),
               (-418, 11.6, HOT), (-414, 11.2, RUBBER)], 32, 0.5)  # fmt: skip
        feathers(local, [(-409, 16.4), (-415, 16.6), (-420, 16.0), (-425.5, 14.4)], 12, 0.45, BLACK, HOT, GOLD, rows=4, keel=None, sharp=1.4)
        ringed(local, np.eye(4), [(-413, 6.2, BLACK), (-420, 6.0, GOLD), (-421, 6.4, GOLD, 0.2), (-422.4, 5.6, BLACK), (-427, 2.6, GOLD), (-427.6, 2.8, GOLD),
               (-428.4, 1.8, GOLD), (-432, 0, GOLD)], 20, 0.4)  # fmt: skip
        ringed(local, np.eye(4), [(-415, 11.6, ENGINE, 0, 0.35), (-416, 9, ENGINE, 0, 1), (-415, 6.0, ENGINE, 0, 0.35)], 32)
        vanes(local, move(0, 0, -417.4), 5.8, 11.8, 12, 2.6, (66, 50), 0.5, GOLD, 0.2, 3)
    geo.add(local, m)
    # Pylon: a blade that sweeps forward, with a line of light in it
    ring = lambda x, z0, z1, h: [(x, h * 0.3, z0), (x, h, z0 - (z0 - z1) * 0.25), (x, h * 0.8, z0 - (z0 - z1) * 0.7), (x, 0, z1), (x, -h * 0.8, z0 - (z0 - z1) * 0.7), (x, -h, z0 - (z0 - z1) * 0.25), (x, -h * 0.3, z0)]  # noqa: E731
    loft(geo, [ring(20, -326, -392, 5.0), ring(38, -338, -388, 3.6), ring(60, -350, -386, 3.4)], BLACK, 0.42)
    with polished(geo):
        for s in (1, -1):
            bar(geo, [(20, s * 5.0, -342.5), (38, s * 3.6, -350.5), (60, s * 3.4, -359)], (0, s, 0), 2.6, 1.2, GOLD)
            bar(geo, [(20, s * 3.4, -374), (38, s * 2.6, -374.5), (60, s * 2.4, -376)], (0, s, 0), 1.8, 1.0, GOLD)
            f = Face([(24, s * 4.6, -352), (56, s * 3.2, -362), (56, s * 2.6, -373), (24, s * 3.7, -371)], (0, s, 0), FRONT)
            b0, b1 = sorted((f.flat((26, 0, 0))[1], f.flat((54, 0, 0))[1]))
            arcade(geo, f, rng, f.flat((40, 0, -370.5))[0], b0, b1, 6.0, 5.6, 1.2, 0.75, (0.1, 0.35), deep=0.8)
            pipe(geo, curve([(22, s * 4.4, -332), (40, s * 3.8, -342), (58, s * 5.0, -352)], 6), 0.6, 8, HOT)


# --- all of it ------------------------------------------------------------------------------------


def heart(model):
    ball(model.part("core"), HEART_AT, 40.0, HEART, 1.0, 42, 22)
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


# What parts turn about, where they have no hinge. Without these it would be the middle of their bounds,
# and every new ornament would change how a shell swings open.
SEATS = {
    "face_1": (64.952, 84.4864, 81.2953), "rays_1": (70.3404, 147.5172, 67.3639), "back_1": (64.3118, 87.523, 38.2638), "arm_1": (75.7459, 139.5286, 51.4461),
    "shell_1": (63.6528, 99.2348, -62.4979), "stern_1": (42.0291, 64.5861, -212.1643), "spine_1": (14.003, 21.4115, -342.1046), "pod_1": (55.8766, 0, -373.77),
}  # fmt: skip


def main():
    model = Model("boss_eclipse", fine=0.35)
    rng = np.random.default_rng(1010)
    hull = model.part("hull")
    face_sector(model.part("face_1"), rng)
    six(model, "face")
    channels(model)
    with polished(hull):
        rim(hull, model.part("corona"))
    with polished(model.part("rays_1")) as crown:
        flames_sector(crown)
        rim_sector(crown)
    six(model, "rays")
    back_sector(model.part("back_1"), rng)
    six(model, "back")
    eye_socket(hull)
    eye(model)
    iris(model)
    arm(model.part("arm_1"), rng)
    six(model, "arm")
    generator(model)
    six(model, "generator")
    with polished(model.part("shell_1"), (GOLD,)) as part:
        shell(part, rng)
    six(model, "shell")
    lantern(hull)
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
    for name, seat in SEATS.items():
        model.pivot(name, seat)
    for name, geo in model.parts.items():
        n = 1 + sum(1 for source, _ in model.copies.values() if source == name)
        print(f"    {name:<16}{geo.triangles():>7} x {n:<3}{n * geo.triangles():>8}")
    model.finish(ao_distance=30, ao_samples=int(os.environ.get("AO", 64)))


if __name__ == "__main__":
    main()
