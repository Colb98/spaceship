"""Builds the Bastion, the boss of chapter 9: a fortress of nine hundred metres with a trench through it.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_bastion.py

Origin: middle of the floor of the trench, which runs along z. Outside sheer walls with rows of
small lights, inside a canyon of ribs, pipes and lit slots that leads from reactor to reactor.
Volumes: src/gameplay/enemies/Bastion.ts. Whatever the walls hide lies in slots too narrow for a
ship, and nothing stands more than two and a half metres out of them: one can fly along them at full
speed. All depth is won inwards, behind the volumes of the simulation.

The fortress is put together from modules that are drawn many times (`Model.copy`). In the trench
they are 45 m long: that grid brings all reactors and bridges to the middle of a module.
Parts that code turns: `cannon_mount`, `cannon`, `cannon_iris`, `cage_1_a` to `cage_3_b`.

Walls are built on an `Elevation`: a is the height, b runs along the wall, `out` stands in front of it.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import finekit  # noqa: E402
from citadelkit import (  # noqa: E402
    BLACK, BRONZE, STONE, Body, Face, arcade, bar, battlement, bounds, cable, casemate, cladding, corbels, counted, course, cut_plan, duct,
    elevation, glow, handwheel, lancet, lattice, light_pier, lining, octagon, ogive, pier, pierced, post, recess, rect, smoothed,
    rod, rooms, saucer, sheet, shine, slit, spire, studs, tank, tone, tower, tray, turned, upright, walkway, windings,
)  # fmt: skip
from shipkit import (  # noqa: E402
    BARE, ENGINE, HEART, HIDDEN, HOT, LAMP, MACHINERY, RUBBER, SIGNAL, STRIP, Curve, Model, Surface, Tube, lathe, look, matrix, move, pipe, plate, rotate,
    slab, unit, vec,
)  # fmt: skip

model = Model("boss_bastion", fine=0.3)
rng = np.random.default_rng(900)
UP, DOWN = vec(0, 1, 0), vec(0, -1, 0)
STEP = 45.0
HALF = STEP / 2
WALL, HIGH, END, OUT, DEEP = 65.0, 100.0, 450.0, 185.0, -64.0
REACTORS = (-210.0, 60.0, 330.0)
BRIDGES = (-75.0, 195.0)
BACK = 13.0  # how far the slots of the trench reach into the wall

# Places about which the parts turn. They stay what they were in the first model, whatever is added to one side
# of a module: the game stores where its copies stand by them.
MIDDLES = {
    "wall_d": (68.813, 49.942, -392.8), "wall_b": (68.813, 49.942, -347.8), "wall_a": (68.813, 49.942, -302.8), "wall_e": (68.813, 49.942, -257.8),
    "wall_r": (68.003, 49.942, -212.8), "wall_c": (68.813, 49.942, -167.8), "wall_g": (68.813, 49.942, -77.8), "floor_a": (0, -1.2, -390),
    "floor_b": (0, -1.2, -345), "floor_r": (0, 0.486, -210), "mouth": (68.55, 49.95, -431.25), "end_rib": (69, 49.944, 444.1),
    "facade": (125, 23, -451.328), "sill": (0, -28.55, -451.491), "corner": (164, 134.447, -423), "side_a": (177.644, 18.332, -412.5),
    "side_b": (177.644, 18.454, -337.5), "deck": (125.073, 117.5, -412.5), "bottom": (0, -64.8, -375), "bridge": (0, 80.341, -75),
}  # fmt: skip


def place(z, left=False):
    """Matrix that brings a module from the middle of the right wall to z, or across the trench."""
    return move(0, 0, z) @ rotate("y", 180) if left else move(0, 0, z)


def storeys(g, w, a0, a1, b0, b1, count, pitch, out=0.0, lit=0.6, deep=1.3, share=0.5, emit=(0.15, 0.8), code=BLACK, trim=None, dice=rng):
    """Rows of rooms over one another, with a sill of its own under each and plates between them."""
    step = (a1 - a0) / count
    high = step * share
    for i in range(count):
        a = a0 + step * (i + 0.5)
        rooms(g, w, dice, a, b0, b1, high, pitch, lit, emit, out, deep, code=code, trim=trim)
        foot = a - high / 2 - 0.5
        course(g, w, foot, [(b0 - 0.7, out), (b1 + 0.7, out)], [(-0.45, -0.3), (-0.45, 0.25), (-0.1, 0.55), (0.1, 0.55), (0.1, -0.3)],
               BRONZE if i == 0 else code, wear=0.4)  # fmt: skip
    for i in range(count + 1):
        low = a0 + step * i - (step - high) / 2 + 0.6 if i else a0 - 0.3
        top = a0 + step * i + (step - high) / 2 - 1.1 if i < count else a1 + 0.3
        if top - low > 0.5:
            cladding(g, w, rect(low, top, b0 - 0.5, b1 + 0.5), 0.12, code, out=out - 0.15, soft=0.1, shade=tone(dice, 0.45, 0.15))


# --- walls of the trench --------------------------------------------------------------------

W = elevation((WALL, 0, 0), (-1, 0, 0))  # right wall; b runs against z
ROOM = 17.4  # half the way between two ribs


def bay(name, hall=False):
    """Module of the right wall around z = 0 with what all of them share: a rib between it and the one
    before it, the cornice, the gallery at half height. `hall` leaves its lower half open to the back."""
    g = model.part(name)
    for a0, b0, b1 in ((48.0, -HALF, HALF), (-0.5, -HALF, -17.0), (-0.5, 17.0, HALF)) if hall else ((-0.5, -HALF, HALF),):
        plate(g, W, rect(a0, HIGH if b1 - b0 > 9 else 48.0, b0, b1), [(0, -BACK - 0.5, 0), (0, -BACK, 0)], MACHINERY, tone=0.35)
    rib(g, HALF)
    cornice(g)
    walkway(g, W, 51.9, -ROOM - 0.4, ROOM + 0.4, 3.3, out=-2.4, pitch=8.9, light=0.95)
    return g


def rib(g, b):
    """Bundle pier from the floor to the edge, with a line of light in a groove down its front, and
    mains on its flanks: from inside the trench one sees more of those than of the walls."""
    half = 3.6
    plan = [(b - half, -BACK - 0.3), (b - half, -0.9), (b - half + 0.9, 0.0), (b - 1.3, 0.0), (b - 0.9, -0.6), (b + 0.9, -0.6), (b + 1.3, 0.0),
            (b + half - 0.9, 0.0), (b + half, -0.9), (b + half, -BACK - 0.3)]  # fmt: skip
    pier(g, W, plan, [(-0.5, 0), (100.6, 0)], sides=[STONE, BLACK, BLACK, STONE, BLACK, STONE, BLACK, BLACK, STONE], shade=0.45)
    # Foot and head
    pier(g, W, cut_plan(b, 4.1, 0.55, 1.0, BACK), [(-0.5, 0.75), (6.6, 0.75), (7.4, 0.3), (7.4, 0.05), (10.6, 0.05), (11.2, 0.3), (12.0, 0.3), (12.4, -0.6)],
         codes=[BLACK, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BRONZE])  # fmt: skip
    cladding(g, W, rect(1.0, 5.6, b - 2.9, b + 2.9), 0.3, BLACK, out=1.3, soft=0.2, layer=0.7, second=BRONZE, shade=tone(rng))
    pier(g, W, cut_plan(b, 4.1, 0.4, 1.0, BACK), [(78.4, -0.8), (79.0, 0.0), (80.0, 0.0), (80.4, -0.25), (84.0, 0.0), (89.4, 0.9), (90.0, 1.2), (90.8, 1.2),
                                                  (91.1, 0.95), (98.6, 0.95), (99.2, 1.35), (100.6, 1.35)],
         codes=[BRONZE, BRONZE, BLACK, BLACK, BLACK, BRONZE, BRONZE, BLACK, BLACK, BRONZE, BRONZE])  # fmt: skip
    cladding(g, W, [(92.0, b - 3.0), (96.2, b - 3.0), (97.8, b - 1.6), (97.8, b + 1.6), (96.2, b + 3.0), (92.0, b + 3.0)], 0.4, BRONZE, out=1.3, soft=0.2)
    for q in (-1.9, 0, 1.9):
        glow(g, W, rect(81.2, 82.4, b + q - 0.5, b + q + 0.5), 0.62, (0.5, 0.95))
    # Light between clasps
    cuts = np.linspace(17.0, 63.0, 7)
    for i, (a0, a1) in enumerate(zip(cuts, cuts[1:])):
        glow(g, W, rect(a0 + 0.35, a1 - 0.35, b - 0.42, b + 0.42), -0.42, 1.0, STRIP)
    for i, a in enumerate(cuts):
        if i % 6:
            post(g, W, a - 0.35, a + 0.35, b, 3.0, -0.6, 0.3, BLACK)
        else:
            course(g, W, a, cut_plan(b, half, 0.0, 0.9, 4), [(-0.7, -0.4), (-0.7, 0.2), (-0.4, 0.5), (0.4, 0.5), (0.7, 0.2), (0.7, -0.4)], BRONZE, cap=HIDDEN)
    cladding(g, W, rect(65.5, 76.5, b - 2.2, b + 2.2), 0.4, BLACK, soft=0.2, shade=0.6)
    for s in (1, -1):
        side, deep = flank(W, b + s * half, s)
        for a0, a1 in ((13.5, 49.0), (55.5, 77.5)):
            cladding(g, side, rect(a0, a1, *sorted((deep * 1.2, deep * 4.4))), 0.25, STONE, soft=0.12, shade=tone(rng, 0.4))
        for d, r, code in ((5.4, 0.5, BLACK), (6.8, 0.42, BRONZE)) if s > 0 else ((5.2, 0.42, BARE), (6.5, 0.55, BLACK)):
            pipe(g, [side.place(a, deep * d, r + 0.25) for a in (12.0, 88.0)], r, 8, code)
        for a in (22.0, 38.0, 66.0):
            bar(g, side, a, *sorted((deep * 4.7, deep * 7.6)), 0.7, 0.0, 1.3, BRONZE if a == 38.0 else BLACK)


def flank(w, b, s):
    """Side of something that stands in front of a wall at b, and looks along b (s is 1) or against it. Returns
    it with the sign of its own b on the way back into the wall."""
    side = elevation(w.place(0, b, 0), w.m[:3, 0] * s, w.m[:3, 2])
    return side, -float(np.sign(np.dot(side.m[:3, 0], w.m[:3, 1])))


def cornice(g):
    """Edge of the trench: a deep moulding on corbels, with lamps in the shade between them."""
    ends = [(-HALF + 3.9, 0), (HALF - 3.9, 0)]
    course(g, W, 0, ends, [(91.6, -BACK), (91.6, -1.7), (92.2, -1.2), (93.0, -1.0), (93.2, -0.1), (93.8, 0.25), (97.4, 0.25), (97.8, 0.7), (99.0, 0.95),
                           (99.6, 0.95), (100.3, 0.4), (100.3, -BACK)],
           codes=[STONE, BRONZE, BRONZE, BLACK, BLACK, BLACK, BRONZE, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN)  # fmt: skip
    corbels(g, W, 91.7, -ROOM + 1.0, ROOM - 1.0, 5.4, 3.2, 6.4, 1.0, BLACK, out=-4.2, trim=BRONZE)
    for b in np.linspace(-13.67, 13.67, 6):
        glow(g, W, rect(88.6, 89.9, b - 1.5, b + 1.5), -3.9, float(rng.uniform(0.4, 0.85)))
    lining(g, [W.place(a, b, -4.1) for a, b in ((84, -ROOM - 1), (84, ROOM + 1), (92, ROOM + 1), (92, -ROOM - 1))], W.m[:3, 1], STONE, (8, 2))
    for i, b in enumerate((-11.9, 0.0, 11.9)):
        cladding(g, W, rect(94.2, 97.1, b - 5.6, b + 5.6), 0.3, BRONZE if i == 1 else BLACK, out=0.2, soft=0.15, layer=0.6, second=BLACK, shade=tone(rng))


def mains(g, runs=((-3.0, 3.3, 2.3, BRONZE), (-3.0, 8.4, 1.6, BLACK), (-2.7, 11.6, 0.9, BARE), (-5.4, 11.4, 0.7, BLACK))):
    """Mains along the foot of the wall. They run on through all modules, on saddles."""
    for out, a, r, code in runs:
        duct(g, [W.place(a, -HALF, out), W.place(a, HALF, out)], r, 8, code, collars=2 if r > 1.5 else 0, seen=(-0.8, 0.6, 0))
    for b in (-11.5, 0.0, 11.5):
        course(g, W, 0, [(b - 0.5, 0), (b + 0.5, 0)], [(-0.5, -8), (-0.5, -0.9), (0.8, -0.7), (1.6, -1.9), (5.6, -1.9), (6.2, -1.2), (7.0, -1.2), (7.2, -2.4),
                                                       (10.2, -2.4), (10.6, -1.8), (13.0, -1.8), (13.4, -2.4), (13.4, -8)],
               BLACK, wear=0.35)  # fmt: skip


def heads(g, a, spread=ROOM, out=-0.2, code=BLACK):
    """Band of metal that closes a slot above or below."""
    course(g, W, a, [(-spread, out), (spread, out)], [(-0.9, -BACK + 1), (-0.9, -0.5), (-0.5, 0.0), (0.5, 0.0), (0.9, -0.5), (0.9, -BACK + 1)], code,
           codes=[STONE, code, BRONZE, code, STONE], cap=HIDDEN)  # fmt: skip


def bay_armour():
    """Shields in three tiers with light in the joints: the plain wall that the others stand out from."""
    g = bay("wall_a")
    mains(g)
    columns = ((-17.6, -9.9), (-8.3, -0.8), (0.8, 8.3), (9.9, 17.6))
    for i, a in enumerate((14.4, 26.2, 38.0)):
        for k, (b0, b1) in enumerate(columns):
            bronze = (i, k) in ((1, 1), (1, 2))
            shade = tone(rng)
            course(g, W, a, [(b0, 0), (b1, 0)], [(-0.4, -4.4), (-0.4, -1.4), (0.2, -0.3), (1.0, 0.35), (2.0, 0.55), (9.6, -0.95), (10.4, -1.5), (10.9, -2.4),
                                                 (10.9, -4.4)], BRONZE if bronze else BLACK, cap=STONE, shade=shade)  # fmt: skip
            face = W.face(a + 2.6, a + 9.0, b0 + 0.7, b1 - 0.7, 0.43, 1.26)
            plain = (i + k) % 3 == 1
            cladding(g, face, face.outline, 0.4, BLACK, soft=0.2, layer=0.9 if (i + k) % 3 == 0 else 0.0, shade=tone(rng))
            if plain:
                finekit.dress(g, face, 0, 0, 4.4, 3.6, 0.6, 0.4, codes=(BLACK, BRONZE), metal=BARE, kinds=("terrace",), turn=k)
    for b in (-9.1, 0.0, 9.1):
        for a0, a1 in ((16.5, 24.8), (26.2, 36.4), (38.0, 46.5)):
            glow(g, W, rect(a0, a1, b - 0.55, b + 0.55), -2.4, 0.95, STRIP)
        post(g, W, 14, 49, b, 2.6, -7, -2.5, STONE)
    heads(g, 49.6)
    # Above: a keep of lit storeys between two casemates
    pier(g, W, cut_plan(0, 8.8, 0.3, 1.2, 9), [(54, -0.4), (55, 0), (57.0, 0), (57.4, -1.2)], codes=[BRONZE, BLACK, BRONZE])
    pier(g, W, cut_plan(0, 8.8, 0.3, 1.2, 9), [(79.6, -1.2), (80.2, 0), (83.4, 0), (84.2, 0.4), (85.4, 0.4), (86.2, -0.6)],
         codes=[BRONZE, BLACK, BRONZE, BRONZE, BLACK])  # fmt: skip
    for s in (1, -1):
        pier(g, W, cut_plan(s * 7.7, 1.1, 0.3, 0.5, 9), [(56, 0), (81, 0)], wear=0.5)
    lining(g, [W.place(a, b, -1.35) for a, b in ((57, -7), (57, 7), (80, 7), (80, -7))], W.m[:3, 1], BLACK)
    storeys(g, W, 57.6, 79.6, -5.6, 5.6, 4, 2.4, out=-0.9, lit=0.75, deep=0.35)
    for s in (1, -1):
        b = s * 13.4
        for a0, a1, lean in ((54.6, 58.2, 0.0), (68.6, 77.6, 0.4), (78.4, 86.4, 0.5)):
            face = W.face(a0, a1, b - 3.9, b + 3.9, -1.0, lean)
            cladding(g, face, face.outline, 0.6, BLACK, base=-3.0, soft=0.3, layer=0.9, shade=tone(rng))
        casemate(g, W, 63.4, b, 7.4, 8.6, out=-1.2, reach=3.0)
    return g


def bay_machine():
    """Open slot with tanks standing in it, a pipe rack and the room of its keepers above."""
    g = bay("wall_b")
    mains(g)
    heads(g, 15.4)
    lining(g, [W.place(a, b, -10.4) for a, b in ((14, -18.5), (14, 18.5), (50, 18.5), (50, -18.5))], W.m[:3, 1], STONE, (8, 7))
    for i, b in enumerate((12.4, 4.2, -4.0, -12.2)):
        c = W.place(33.0, b, -4.9)
        tank(g, look(c, UP, (0, 0, 1)), 15.6, 3.7, 8, 1, BLACK if i != 1 else BRONZE, seen=W.m[:3, 1])
        # Gauge
        tray(g, W, rect(23.4, 31.4, b - 0.85, b + 0.85), 0.35, 0.35, 0.5, BRONZE, RUBBER)
        glow(g, W, rect(23.9, 23.9 + 7.0 * (0.45 + 0.17 * i), b - 0.42, b + 0.42), 0.0, (1.0, 0.7))
        duct(g, [W.place(48.4, b, -4.9), W.place(59.0, b, -4.9), W.place(62.5, b - 3, -4.9), W.place(90, b - 3, -4.9)], 1.05, 6, BARE if i % 2 else BRONZE,
             collars=1, least=20, seen=W.m[:3, 1])  # fmt: skip
        if i % 2:
            handwheel(g, upright(W.m, 19.4, b, -0.55), 1.15, sides=10)
        duct(g, [W.place(18.4, b, -3.0), W.place(18.4, b + 4.1, -3.0)], 0.5, 6, BARE, seen=W.m[:3, 1])
    for a in (17.4, 47.6):
        course(g, W, a, [(-ROOM - 1, -1.5), (ROOM + 1, -1.5)], [(-0.9, -8), (-0.9, 0.3), (-0.4, 0.8), (0.4, 0.8), (0.9, 0.3), (0.9, -8)], BLACK,
               codes=[STONE, BLACK, BRONZE, BLACK, STONE], cap=HIDDEN)  # fmt: skip
    for b in (8.3, 0.1, -8.1):
        rod(g, W.place(17, b, -1.1), W.place(48, b, -1.1), 0.3, BARE, 6)
    # Rack above: compressors on two levels, and a bow window that looks down on them
    for a in (57.6, 86.6):
        bar(g, W, a, -ROOM - 1, ROOM + 1, 1.4, -11, -1.8, BLACK)
    for a, b, r, h in ((66.0, 9.8, 2.6, 4.6), (74.5, 9.8, 2.6, 4.6)):
        m = look(W.place(a, b, -7.6), W.m[:3, 0], UP)
        windings(g, m, r * 0.82, -h * 0.75, h * 0.75, 4, r * 0.22, 12, BRONZE if a < 70 else BLACK, seen=W.m[:3, 1])
        for s in (1, -1):
            turned(g, [(h * 0.74, r * 1.1), (h * 0.84, r * 1.1), (h * 0.95, r * 0.8), (h * 0.95, 0)], m if s > 0 else m @ rotate("x", 180), 12, W.m[:3, 1],
                   code=BLACK, wear=[0.4, 0.5, 0.5, 0])  # fmt: skip
        course(g, W, a - r - 1.6, [(b - 3.6, 0), (b + 3.6, 0)], [(-0.6, -11), (-0.6, -4.2), (0.2, -4.0), (1.4, -4.6), (1.4, -11)], BLACK)
    pier(g, W, [(-15.6, -10), (-15.6, -1.4), (-12.6, 0.9), (-6.6, 0.9), (-3.6, -1.4), (-3.6, -10)], [(60.4, -1.6), (62.0, 0.0), (64.4, 0.0), (64.8, -0.5)],
         codes=[BRONZE, BLACK, BRONZE])  # fmt: skip
    pier(g, W, [(-15.6, -10), (-15.6, -1.4), (-12.6, 0.9), (-6.6, 0.9), (-3.6, -1.4), (-3.6, -10)],
         [(74.4, -0.5), (74.8, 0.2), (76.4, 0.2), (77.6, -1.2), (80.6, -2.4)], codes=[BRONZE, BRONZE, BLACK, BLACK])  # fmt: skip
    storeys(g, W, 64.6, 74.6, -12.4, -6.8, 2, 1.9, out=0.0, lit=0.95, deep=1.0, emit=(0.4, 0.95))
    for s, b0, b1 in ((1, -15.6, -12.6), (-1, -6.6, -3.6)):
        ends = (W.place(64.4, b0, -1.4 if s > 0 else 0.9), W.place(64.4, b1, 0.9 if s > 0 else -1.4))
        cant = Face([*ends, ends[1] + UP * 10.4, ends[0] + UP * 10.4], W.m[:3, 1] - W.m[:3, 0] * s, UP)
        cladding(g, cant, cant.outline, 0.0, BLACK, soft=0.1)
    for a in (59.6, 80.8):
        finekit.dress(g, W.moved(out=-6), a + 1.4, -9.6, 9, 4, 1.6, codes=(BLACK, BRONZE), kinds=("ribs",), turn=0)
    return g


def bay_turbine():
    """A fan as high as a house, light behind its blades, and the lit rooms of its crew above."""
    g = bay("wall_c")
    c = W.place(31.5, 0, 0)
    m = look(c, W.m[:3, 1], UP)
    lathe(g, [(-10, 14.4), (-3.0, 14.4), (-0.4, 15.0), (0.9, 15.4), (1.5, 16.0), (1.5, 16.9), (0.3, 17.4), (0.3, 18.2), (-0.4, 18.6), (-4, 18.6)], m, 36,
          codes=[STONE, BLACK, BLACK, BRONZE, BRONZE, BRONZE, BLACK, BLACK, BLACK], wear=[0, 0, 0.2, 0.5, 0.6, 0.6, 0.3, 0.5, 0.4, 0], cap=(False, False),
          tone=0.5)  # fmt: skip
    studs(g, m @ move(0, 0, 0.3), 17.8, 9, 0.45, 0.3)
    ring = [vec(0, math.cos(t), math.sin(t)) for t in np.arange(19) * math.pi / 9]
    for r0, r1, e0, e1 in ((2.0, 9.0, 0.95, 0.5), (9.0, 14.4, 0.5, 0.12)):  # the furnace behind it
        for d0, d1 in zip(ring, ring[1:]):
            shine(g, [c + vec(9.6, 0, 0) + d * r for d, r in ((d0, r0), (d1, r0), (d1, r1), (d0, r1))], W.m[:3, 1], (e0, e0, e1, e1), STRIP)
    for k in range(9):  # vanes that stand still behind the blades
        t = 2 * math.pi * (k + 0.5) / 9
        d = vec(0, math.cos(t), math.sin(t))
        rod(g, c + d * 3 + vec(8.2, 0, 0), c + d * 14.5 + vec(8.2, 0, 0), 0.5, BLACK, 4)
    count = 9
    for k in range(count):
        t = 2 * math.pi * k / count
        d, w = vec(0, math.cos(t), math.sin(t)), vec(0, -math.sin(t), math.cos(t))
        rows = []
        for r, h, tw in ((3.3, 0.8, 1.9), (6.5, 1.5, 1.8), (10.5, 2.1, 1.4), (14.0, 1.9, 1.0)):
            sweep = 0.02 * (r - 3) ** 2
            rows.append([c + d * r + w * (s * h + sweep) + vec(4.8 - s * tw - 0.35 * (1 - s * s), 0, 0) for s in (-1, 0, 1)])
        sheet(g, rows, 0.32, BLACK if k % 3 else BRONZE, tone(rng))
    lathe(g, [(-8.0, 4.3), (-3.2, 4.2), (-2.2, 3.9), (-1.4, 3.3), (-0.9, 2.5), (-0.9, 2.0), (-0.6, 1.8), (-0.3, 1.1), (-0.25, 0)], m, 20,
          codes=[BLACK, BRONZE, BLACK, BLACK, BRONZE, RUBBER, STRIP, STRIP],
          wear=[0, 0.5, 0.4, 0.3, 0.6, 0.3, 0, 0, 0], emit=[0, 0, 0, 0, 0, 0, 0.6, 0.9, 1], cap=(False, False))  # fmt: skip
    for k in range(3):  # bearer in front of it
        t = 2 * math.pi * k / 3 + math.pi
        d, w = vec(0, math.cos(t), math.sin(t)), vec(0, -math.sin(t), math.cos(t))
        n = W.m[:3, 1]
        stations = ((2.2, 0.8, -1.2, 0.3), (9, 0.55, -0.6, 0.6), (15.8, 1.1, 0.2, 1.4))
        arm = Body([[c + d * r + w * (s * x) + n * o for s, o in ((-1, low), (-1, top), (1, top), (1, low))] for r, x, low, top in stations])
        arm.core(g, 0, BLACK, crisp=True)
    for s in (1, -1):  # spandrels around the ring
        for low in (True, False):
            y0, y1, y2 = (0.4, 13.0, 7.3) if low else (49.4, 41.6, 45.2)
            shape = [(y0, s * 17.8), (y1, s * 17.8), (y2, s * 13.6), (y0, s * 7.0)]
            cladding(g, W, shape, 0.5, BLACK, base=-5, soft=0.25, layer=0.7, second=BRONZE if low else BLACK, shade=tone(rng))
        duct(g, [W.place(0, s * 17.0, -5), W.place(20, s * 17.0, -5), W.place(26, s * 17.0, -7), W.place(37, s * 17.0, -7), W.place(43, s * 17.0, -5),
                 W.place(50, s * 17.0, -5)], 0.7, 8, BARE, seen=W.m[:3, 1])  # fmt: skip
    heads(g, 49.9, code=BRONZE)
    for a, code in ((55.0, BLACK), (85.6, BLACK)):
        course(g, W, a, [(-ROOM - 1, -1.2), (ROOM + 1, -1.2)], [(-1.0, -4), (-1.0, 0.4), (-0.6, 0.9), (0.6, 0.9), (1.0, 0.4), (1.0, -4)], code,
               codes=[STONE, code, BRONZE, code, STONE], cap=HIDDEN)  # fmt: skip
    lining(g, [W.place(a, b, -2.5) for a, b in ((55, -18.5), (55, 18.5), (86, 18.5), (86, -18.5))], W.m[:3, 1], BLACK)
    for b in (-17.0, -5.7, 5.7, 17.0):
        pier(g, W, cut_plan(b, 0.9, -0.4, 0.4, 4), [(55, 0), (86, 0)], wear=0.5)
    for b in (-11.35, 0.0, 11.35):
        storeys(g, W, 56.4, 84.6, b - 3.7, b + 3.7, 3, 2.5, out=-2.0, lit=0.72, deep=0.4, share=0.42)
    walkway(g, W, 70.4, -ROOM, ROOM, 1.7, out=-1.4, pitch=8.7)
    return g


def bay_gate():
    """Blast doors that stand ajar: behind them a hangar with its lamps on."""
    g = bay("wall_d", hall=True)
    outline = [(0.4, -16.8), (35, -16.8), (47.4, -8.4), (47.4, 8.4), (35, 16.8), (0.4, 16.8)]
    recess(g, W, outline, ((1.1, 1.1), (0.9, 1.3), (0.8, 1.2)), 7.0, BLACK, BRONZE, HIDDEN, proud=1.3, edge=0.25)
    for s in (1, -1):
        for a in (6.0, 15.0, 24.0, 33.0):  # the frame, clasped
            cladding(g, W, rect(a - 1.6, a + 1.6, *sorted((s * 14.6, s * 17.0))), 0.35, BRONZE if a in (6.0, 24.0) else BLACK, base=-1.6, out=1.3, soft=0.2)
        slit(g, W, 18.5, s * 17.9, 30, 0.7, high=0.4, frame=0.35, over=-0.4, emit=1.0)
    hall(g)
    for s in (1, -1):  # leaves of the door, with teeth that close into one another
        teeth = [(1.0, 4.6), (9.0, 4.6), (10.6, 6.2), (17.6, 6.2), (19.2, 4.6), (26.2, 4.6), (27.8, 6.2), (34.8, 6.2), (36.4, 4.6), (44.6, 4.6)]
        shape = [(a, s * b) for a, b in teeth] + [(44.6, s * 8.6), (34.2, s * 14.6), (1.0, s * 14.6)]
        cladding(g, W, shape, 0.0, BLACK, base=-2.0, out=-3.4, soft=0.35, layer=0.8, shade=0.55)
        for a in (1.8, 12.3, 20.9, 29.5):
            wide = 13.6 if a < 29 else 12.4
            low = 7.4 if a in (12.3, 29.5) else 5.9
            cladding(g, W, rect(a + 0.6, a + 6.4, *sorted((s * low, s * wide))), 0.5, BRONZE if a == 12.3 else BLACK, out=-3.4, soft=0.2, shade=tone(rng))
        for a in (6.4, 17.0, 27.6):
            shape = [(a - 2.2, s * 6.6), (a - 0.9, s * 6.6), (a + 3.6, s * 12.2), (a + 2.3, s * 12.2)]
            plate(g, W, shape, [(0, -3.4, 0), (0, -2.35, 0.4), (0.16, -2.35, 0.4), (0.2, -2.5, 0)], BLACK, fill_code=STRIP, emit=0.8)
        for a in (4.2, 40.5):
            duct(g, [W.place(a, s * 14.4, -4.9), W.place(a, s * 7.0, -4.9)], 0.45, 8, BARE)
    for b in np.arange(-6, 6.1, 2.4):
        glow(g, W, rect(45.6, 46.5, b - 0.7, b + 0.7), 1.36, float(rng.uniform(0.6, 1)))
    # Above: two tall windows beside a shield
    heads(g, 49.9, code=BRONZE)
    for s in (1, -1):
        lancet(g, W, 55.6, s * 12.2, 8.4, 30.5, rng, 2, 3.8, ((0.6, 0.8), (0.6, 0.9)), 2.6, out=-0.6, emit=(0.5, 0.95))
        cladding(g, W, [(55, s * 17.8), (86.8, s * 17.8), (86.8, s * 12.2), (84.0, s * 14.6), (80.5, s * 16.4), (55, s * 16.4)], 0.3, BLACK, base=-3,
                 out=-1.0, soft=0.2, shade=tone(rng))  # fmt: skip
        pier(g, W, cut_plan(s * 6.9, 1.0, 0.1, 0.5, 5), [(54.6, 0.3), (57, 0.3), (57.8, 0), (84.2, 0), (85, 0.4), (87, 0.4)],
             codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK])  # fmt: skip
    for i, (a0, a1) in enumerate(((55.4, 64.0), (64.8, 76.0), (76.8, 86.6))):
        face = W.face(a0, a1, -5.7, 5.7, -0.3 - 0.5 * i, 0.5)
        cladding(g, face, face.outline, 0.6, BLACK if i != 1 else BRONZE, base=-4, soft=0.35, layer=1.0, second=BLACK, shade=tone(rng))
        finekit.dress(g, face, 0, 0, 6, 4.6, 0.8, 0.95, codes=(BLACK, BRONZE), kinds=("terrace", "ribs"), turn=1)
    return g


def hall(g, w=W, half=14.8, top=44.0, near=-6.6, far=-27.0, foot=0.6, ribs=3, ships=2):
    """Hangar behind a gate: ribs, lamps under its roof, a gantry, and fighters under repair."""
    p = w.place
    n, across = w.m[:3, 1], w.m[:3, 0]
    deep = near - far
    for s in (1, -1):
        lining(g, [p(foot, s * half, near), p(foot, s * half, far), p(top, s * half, far), p(top, s * half, near)], -across * s, STONE, (4, 5), 0.4)
    lining(g, [p(foot, -half, near), p(foot, half, near), p(foot, half, far), p(foot, -half, far)], UP, BLACK, (4, 3), 0.7)
    lining(g, [p(top, -half, near), p(top, half, near), p(top, half, far), p(top, -half, far)], DOWN, STONE, (4, 3), 0.3)
    lining(g, [p(foot, -half, far), p(foot, half, far), p(top, half, far), p(top, -half, far)], n, STONE, (5, 5), 0.4)
    for i in range(ribs):
        d = near - deep * (i + 0.6) / ribs
        at = w.moved(out=d)
        for s in (1, -1):
            post(g, at, foot, top, s * (half - 0.7), 1.5, -0.8, 0.8, BLACK)
        bar(g, at, top - 0.9, -half, half, 1.8, -0.8, 0.8, BLACK)
        for b in np.linspace(-half * 0.62, half * 0.62, 4):
            corners = [p(top - 1.95, b + x, d + y) for x, y in ((-1.5, -0.6), (1.5, -0.6), (1.5, 0.6), (-1.5, 0.6))]
            shine(g, corners, DOWN, float(rng.uniform(0.7, 1.0)))
    for s in (1, -1):
        post(g, w, foot, top, s * half * 0.55, 1.6, far, far + 1.2, BLACK)
        glow(g, w, rect(foot + 3, foot + (top - foot) * 0.5, *sorted((s * half * 0.72, s * half * 0.77))), far + 0.1, 0.7, STRIP)
    bar(g, w, foot + (top - foot) * 0.5, -half, half, 1.4, far, far + 1.6, BLACK)
    rooms(g, w, rng, foot + (top - foot) * 0.62, -half * 0.7, half * 0.7, 2.6, 2.8, 0.85, (0.3, 0.8), out=far + 1.4, deep=1.1)
    recess(g, w, rect(foot, foot + 11, -5.5, 5.5), ((0.8, 0.5), (0.5, 0.6)), 1.0, BLACK, BRONZE, MACHINERY, out=far + 1.2)
    # Gantry with a hook, and two fighters on their cradles
    a = foot + (top - foot) * 0.74
    for s in (1, -1):
        slab(g, (0.9, 1.2, deep * 0.94), w.spot(a, s * (half - 2.0), (near + far) / 2) @ rotate("x", 90), BRONZE)
    slab(g, (half * 2 - 4, 1.3, 1.5), w.spot(a + 1.2, 0, near - deep * 0.55) @ rotate("x", 90), BLACK)
    rod(g, p(a, 2.0, near - deep * 0.55), p(a - 6, 2.0, near - deep * 0.55), 0.14, BARE)
    for b, a in ((-half * 0.52, foot), (half * 0.55, foot))[:ships]:
        parked(g, w.spot(a, b, near - deep * 0.5))


def parked(g, m):
    """A fighter on its cradle, as far as one sees it in passing: nine metres long, nose to the gate."""
    m = m @ rotate("x", 90) @ rotate("y", 180)
    body = Body([[(x * w, y * h + 2.6, z) for x, y in ((-1, 0), (-0.5, 1), (0.5, 1), (1, 0), (0.6, -0.8), (-0.6, -0.8))] for z, w,
                 h in ((-4.2, 0.9, 0.8), (-1.5, 1.5, 1.2), (1.2, 1.1, 1.0), (4.8, 0.2, 0.2))], m)  # fmt: skip
    body.core(g, 0, BLACK, 0.7)
    for s in (1, -1):
        wing = Body([[(s * x, y + h, z) for x, y, z in ((1.0, 2.7, 1.6), (1.0, 2.7, -3.2), (4.6, 1.6, -4.4), (4.6, 1.6, -2.6))] for h in (-0.14, 0.14)], m)
        wing.core(g, 0, BRONZE, 0.5)
    slab(g, (3.4, 1.6, 6.0), m @ move(0, 0.8, 0), MACHINERY)


def bay_radiator():
    """Upright fins between two headers, with the heat of the reactors in the slots between them."""
    g = bay("wall_e")
    mains(g)
    lining(g, [W.place(a, b, -6.8) for a, b in ((13, -18.5), (13, 18.5), (91, 18.5), (91, -18.5))], W.m[:3, 1], STONE, (9, 12))
    for i in range(9):
        b = -ROOM + 2 * ROOM * (i + 0.5) / 9
        wide, front = (0.85, -0.3) if i % 2 == 0 else (0.7, -1.3)
        for a0, a1 in ((14.5, 48.2), (55.6, 88.6)):
            if i % 2:
                a0, a1 = a0 + 2.5, a1 - 2.5
            shade = tone(rng)
            pier(g, W, cut_plan(b, wide, front, 0.45, 7.2), [(a0, 0.1, 3.4), (a0 + 3.0, 0.0, 0.3), (a0 + 4.2, 0), (a1 - 4.2, 0), (a1 - 3.0, 0.0, 0.3),
                                                             (a1, 0.1, 3.4)], BRONZE if i in (2, 6) else BLACK, shade=shade)  # fmt: skip
        if i:
            q = b - ROOM / 9
            for a0, a1, level in ((19, 31, 0.8 if i % 2 else 0.55), (33, 46, 0.55 if i % 2 else 0.8), (61, 84, 0.35)):
                glow(g, W, rect(a0, a1, q - 0.42, q + 0.42), -6.5, (level, level * 0.55), STRIP)
    for a in (21.5, 32.0, 42.0, 62.5, 81.0):  # tie rods
        pipe(g, [W.place(a, -ROOM - 0.6, -2.9), W.place(a, ROOM + 0.6, -2.9)], 0.3, 8, BARE)
    for a, r in ((52.0, 0.0), (86.4, 1.3), (16.6, 1.2)):
        if r:
            duct(g, [W.place(a, -ROOM - 1, -1.7), W.place(a, ROOM + 1, -1.7)], r, 8, BRONZE, collars=3, seen=W.m[:3, 1])
    for a in (28.0, 72.0):
        course(g, W, a, [(-ROOM - 1, 0), (ROOM + 1, 0)], [(-1.0, -6), (-1.0, -0.4), (-0.6, 0.4), (-0.3, 0.7), (0.3, 0.7), (0.6, 0.4), (1.0, -0.4), (1.0, -6)],
               BLACK, codes=[STONE, BLACK, BRONZE, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN)  # fmt: skip
    for b in (-9.6, 9.6):
        finekit.dress(g, W, 54.4, b, 10, 2.6, 1.2, -0.6, codes=(BLACK,), kinds=("ribs",), turn=0)
    return g


def bay_reactor():
    """Beside a reactor: mains as thick as a ship come down the wall and lead to it."""
    g = bay("wall_r")
    lining(g, [W.place(a, b, -11.0) for a, b in ((0, -18.5), (0, 18.5), (91, 18.5), (91, -18.5))], W.m[:3, 1], STONE, (8, 12))
    see = W.m[:3, 1]
    for s in (1, -1):
        b = s * 10.5
        path = [W.place(90, b, -5.0), W.place(12.5, b, -5.0), W.place(3.2, b, -1.0)]
        duct(g, path, 4.5, 12, BLACK, collars=0, seen=see)
        for a in (20, 34, 58, 76):  # couplings with a ring of light
            m = look(W.place(a, b, -5.0), UP, (0, 0, 1))
            turned(g, [(-1.6, 4.5), (-1.3, 5.6), (-0.5, 5.6), (-0.4, 5.2), (0.4, 5.2), (0.5, 5.6), (1.3, 5.6), (1.6, 4.5)], m, 18, see,
                   codes=[BLACK, BRONZE, BRONZE, STRIP, BRONZE, BRONZE, BLACK], wear=[0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0], emit=[0, 0, 0, 0.9, 0.9, 0, 0, 0],
                   cap=(False, False))  # fmt: skip
            for t in (-0.6, 0.6):  # bolts through the flanges, where the trench sees them
                d = see * math.cos(t) + W.m[:3, 0] * math.sin(t)
                rod(g, W.place(a, b, -5.0) + d * 5.35 - UP * 1.55, W.place(a, b, -5.0) + d * 5.35 + UP * 1.55, 0.18, BARE)
        for a0, a1, code in ((24.0, 29.0, BRONZE), (65.0, 70.0, BLACK)):  # bellows
            windings(g, look(W.place(0, b, -5.0), UP, (0, 0, 1)), 4.5, a0, a1, 3, 0.7, 16, code, seen=see)
        handwheel(g, upright(W.m, 43.0, b, 0.6), 2.0, sides=10)
        lathe(g, [(-0.6, 2.4), (0.4, 1.6), (1.3, 0.5)], upright(W.m, 43.0, b, -0.8), 10, BRONZE, wear=[0, 0.5, 0.3], cap=(False, False))
        m = look(W.place(3.4, b, -1.2), (-0.35, 1, 0))
        turned(g, [(-1.4, 6.0), (0.6, 6.0), (1.3, 5.3), (1.3, 4.4)], m, 20, see, code=BRONZE, wear=[0.6, 0.6, 0.6, 0], cap=(False, False))
        studs(g, m @ move(0, 0, 0.9), 5.7, 6, 0.36, 0.4)
        for q, r in ((s * 16.4, 0.7), (s * 5.4, 0.45)):
            duct(g, [W.place(0, q, -5), W.place(58, q, -5), W.place(61, q, -3.4), W.place(90, q, -3.4)], r, 8, BARE, seen=see)
        for a in (15.2, 59.5):  # cradle that holds the main
            course(g, W, a, [(b - 6.4, 0), (b + 6.4, 0)], [(-0.7, -11), (-0.7, -5.4), (-0.3, -4.9), (0.3, -4.9), (0.7, -5.4), (0.7, -11)], BLACK)
    # Spine between them
    pier(g, W, cut_plan(0, 4.4, -0.6, 1.4, 11), [(0, 0.2), (3.5, 0.2), (4.5, 0), (86, 0), (88.5, 0.8), (91.7, 0.8)],
         sides=[STONE, BLACK, BLACK, BLACK, STONE])  # fmt: skip
    for i, (a0, a1) in enumerate(((4.6, 13.8), (14.6, 24.0), (24.8, 34.2), (35.0, 44.4), (56.0, 65.4), (66.2, 75.6), (76.4, 85.6))):
        for s in (1, -1):
            cladding(g, W, rect(a0, a1, *sorted((s * 1.5, s * 3.6))), 0.4, BLACK if i % 3 else BRONZE, out=-0.6, soft=0.2, shade=tone(rng))
        slit(g, W, (a0 + a1) / 2, 0, a1 - a0 - 1.4, 1.2, high=0.35, frame=0.45, over=-0.55, emit=1.0)
        for s in (1, -1):
            glow(g, W, rect(a0 + 2.2, a0 + 3.6, *sorted((s * 2.1, s * 3.0))), -0.12, float(rng.uniform(0.3, 0.8)))
    return g


def bay_bridge():
    """Pier under a bridge: a chapel front in three steps that come forward towards the top."""
    g = bay("wall_g")
    mains(g)
    for i, (a0, a1, half, out) in enumerate(((14.5, 36, 9.4, -2.6), (36, 60, 10.8, -1.2), (60, 84, 12.6, 0.3))):
        for s in (1, -1):  # piers at either side of the window
            for q, h, o in ((half - 1.3, 1.3, 0.0), (half - 3.7, 1.2, -0.7)):
                pier(g, W, cut_plan(s * q, h, out + o, 0.45, 9), [(a0, 0.3), (a0 + 1.6, 0.3), (a0 + 2.2, 0), (a1 - 2.6, 0), (a1 - 1.6, 0.35), (a1, 0.35)],
                     codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK], shade=tone(rng))  # fmt: skip
        course(g, W, a1, [(-half - 0.2, -9), (-half - 0.2, out), (half + 0.2, out), (half + 0.2, -9)],
               [(-1.4, -0.3), (-1.4, 0.2), (-0.7, 0.6), (-0.5, 0.95), (0.3, 0.95), (0.6, 0.5), (0.9, -0.6)],
               BLACK, codes=[BLACK, BLACK, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN)  # fmt: skip
        lancet(g, W, a0 + 1.2, 0, 9.6 + i, a1 - a0 - 3.4, rng, 3 if i else 2, 3.6, ((0.6, 0.8), (0.5, 0.9), (0.4, 0.8)), 3.4, out=out - 0.9, emit=(0.5, 1.0),
               bars=0.55)  # fmt: skip
        cladding(g, W, rect(a0, a1, -half + 2, half - 2), 0.0, BLACK, base=-1.5, out=out - 4.4)
        for s in (1, -1):
            finekit.dress(g, W, a1 - 3.6, s * 5.0 if i else s * 4.6, 2.2, 2.2, 0.5, out - 0.55, codes=(BRONZE, BLACK), kinds=("terrace",))
    for s in (1, -1):
        side = s * 15.4
        low = 13.6
        for i, (a0, a1) in enumerate(((14.6, 25.4), (26.2, 37.0), (37.8, 48.6), (55.6, 66.6), (67.4, 77.6), (78.4, 86.6))):
            b0, b1 = sorted((s * (low if a0 > 58 else low - 1.6), s * 17.7))
            face = W.face(a0, a1, b0, b1, -3.6, 0.3)
            cladding(g, face, face.outline, 0.5, BLACK, base=-3, soft=0.2, layer=0.7, shade=tone(rng))
            glow(g, W, rect(a0 + 6.2, a0 + 7.8, side - 0.6, side + 0.6), -3.15, float(rng.uniform(0.35, 0.9)))
        duct(g, [W.place(14, s * 12.6, -2.6), W.place(50, s * 12.6, -2.6)], 0.55, 8, BARE)
    return g


BAYS = {"a": bay_armour, "b": bay_machine, "c": bay_turbine, "d": bay_gate, "e": bay_radiator, "r": bay_reactor, "g": bay_bridge}
#         -390 -345 -300 -255 -210 -165 -120 -75 -30   15   60  105  150  195  240  285  330  375  420
RIGHT = "   d    b    a    e    r    c    a    g   b    d    r    e    c    g    a    b    r    d    a".split()
LEFT = "    a    c    e    b    r    a    d    g   e    a    r    b    a    g    c    e    r    a    b".split()


def walls():
    used = {}
    for left, row in ((False, RIGHT), (True, LEFT)):
        for i, kind in enumerate(row):
            z = -390 + STEP * i
            name = f"wall_{kind}"
            if kind not in used:
                g = BAYS[kind]()
                counted(g, name)
                used[kind] = place(z, left)
                HOME[name] = used[kind]
            else:
                n = sum(1 for k in model.copies if k.startswith(name)) + 2
                model.copy(f"{name}_{n}", name, place(z, left) @ np.linalg.inv(used[kind]))


HOME = {}  # where the first module of each kind stands; its geometry moves there at the end


# --- floor ----------------------------------------------------------------------------------

F = elevation((0, 0, 0), UP, (0, 0, 1))  # the floor: a runs along the trench, b to the right


def channel(g, a0, a1, half=8.7, deep=6.4):
    """Open duct down the middle of the floor: mains on saddles, the walls of it lit from the edges."""
    for s in (1, -1):
        lining(g, [F.place(a0, s * half, 0.4), F.place(a1, s * half, 0.4), F.place(a1, s * (half - 0.8), -deep), F.place(a0, s * (half - 0.8), -deep)],
               (-s, 0, 0), STONE, (6, 2))  # fmt: skip
    lining(g, [F.place(a0, -half, -deep), F.place(a0, half, -deep), F.place(a1, half, -deep), F.place(a1, -half, -deep)], UP, MACHINERY, (3, 5))
    for x, y, r, code, collars in ((-4.6, -2.0, 2.3, BLACK, 2), (4.6, -2.0, 2.3, BLACK, 2), (0, -4.0, 1.25, BRONZE, 0), (-1.2, -1.9, 0.42, BARE, 0),
                                   (0.6, -1.7, 0.6, BARE, 0)):  # fmt: skip
        duct(g, [(x, y, a0), (x, y, a1)], r, 8, code, collars=collars, seen=UP)
    for a in np.arange(a0 + 7.5, a1, 15.0):  # saddles
        course(g, F, a, [(-half, 0), (-7.0, 0), (-6.4, -2.2), (-2.6, -2.2), (-1.9, -0.9), (1.9, -0.9), (2.6, -2.2), (6.4, -2.2), (7.0, 0), (half, 0)],
               [(-0.7, -3.2), (-0.7, 0.1), (-0.4, 0.4), (0.4, 0.4), (0.7, 0.1), (0.7, -3.2)],
               BLACK, codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK], cap=HIDDEN)  # fmt: skip


LONGWAYS = elevation((0, 0, 0), UP, (-1, 0, 0))  # the floor with b along the trench; a runs to the left


def along(g, x, z0, z1, section, code=BLACK, **more):
    """Profile that runs down the trench at x. `section` lists (towards the wall, up)."""
    s = 1 if x > 0 else -1
    course(g, LONGWAYS, -x, [(z0, 0), (z1, 0)], [(-s * wide, high) for wide, high in section], code, **more)


def curbs(g, a0, a1):
    """The two lines of light that lead from reactor to reactor."""
    for s in (1, -1):
        c = s * 11.1
        along(g, c, a0, a1, [(-2.3, -3), (-2.3, 0.35), (-1.9, 0.75), (-0.95, 0.75), (-0.75, 0.5), (0.75, 0.5), (0.95, 0.75), (1.9, 0.75), (2.3, 0.35),
                             (2.3, -3)], wear=0.45)  # fmt: skip
        cuts = np.linspace(a0, a1, max(2, round((a1 - a0) / 7.5) + 1))
        for z0, z1 in zip(cuts, cuts[1:]):
            glow(g, F, rect(z0 + 0.3, z1 - 0.3, c - 0.5, c + 0.5), 0.56, 0.92, STRIP)
            bar(g, F, z0, c - 0.8, c + 0.8, 0.6, 0.3, 0.72, BRONZE, ends=False)


def well(g, a, b, half, kind):
    """Shaft in the floor under a frame: a fan, lit rooms or a ladder of pipes down there."""
    x = recess(g, F, rect(a - half, a + half, b - half, b + half), ((1.0, 0.7), (0.5, 0.5)), 3.4, BLACK, BRONZE, RUBBER, proud=0.7, edge=0.16)
    r = half - x
    if kind == "fan":
        lathe(g, [(-3.3, r * 0.94), (-1.6, r * 0.94), (-1.3, r * 0.99), (-1.3, r * 1.5)], upright(F.m, a, b), 16, codes=[STONE, BRONZE, BLACK],
              wear=[0, 0.5, 0.3, 0], cap=(False, False))  # fmt: skip
        shine(g, [F.place(a + math.sin(t) * r * 0.93, b + math.cos(t) * r * 0.93, -3.2) for t in np.arange(12) * math.pi / 6], UP, 0.4, STRIP)
        for k in range(7):
            t = 2 * math.pi * k / 7
            d, w = vec(math.cos(t), 0, math.sin(t)), vec(-math.sin(t), 0, math.cos(t))
            c = F.place(a, b, -2.2)
            sheet(g, [[c + d * q + w * (s * h) + UP * (s * 0.42) for s in (-1, 1)] for q, h in ((0.8, 0.45), (r * 0.9, 1.05))], 0.16, BLACK)
        lathe(g, [(-3, 1.1), (-1.7, 1.1), (-1.4, 0.7), (-1.4, 0)], upright(F.m, a, b), 14, BRONZE, wear=[0, 0.4, 0.5, 0], cap=(False, False))
    elif kind == "rooms":
        for q in np.linspace(-r * 0.66, r * 0.66, 3):
            for p in (-r * 0.5, r * 0.5):
                level = float(rng.uniform(0.35, 0.85))
                glow(g, F, rect(a + q - 0.9, a + q + 0.9, b + p - r * 0.36, b + p + r * 0.36), -3.3, (level * 0.6, level))
        for q in np.linspace(-r, r, 4)[1:-1]:
            bar(g, F, a + q, b - r, b + r, 0.6, -3.4, -2.3, BLACK)
        post(g, F, a - r, a + r, b, 0.6, -3.4, -2.0, BLACK)
    else:
        for q in np.linspace(-r * 0.7, r * 0.7, 4):
            duct(g, [F.place(a + q, b - r, -2.4), F.place(a + q, b + r, -2.4)], 0.5, 8, (BARE, BRONZE)[int(q > 0)], collars=1, seen=UP)
        glow(g, F, rect(a - r, a + r, b - 0.5, b + 0.5), -3.3, 0.5, STRIP)


def floor_plain(name, seed, wells):
    """Conduits in a channel between two lines of light, decks with shafts and machines at either side."""
    g = model.part(name)
    r = np.random.default_rng(seed)
    for s in (1, -1):
        plate(g, F, rect(-HALF, HALF, *sorted((s * 8.8, s * (WALL + 14)))), [(0, -3.6, 0), (0, -2.8, 0)], MACHINERY, tone=0.35)
    channel(g, -HALF, HALF)
    curbs(g, -HALF, HALF)
    for s in (1, -1):
        (a, b, kind), spare = wells[s], wells[s * 2]
        half = 5.6
        holes = [(a, b, half + 0.2), (spare[0], spare[1], 4.4)]
        # Plates around the shafts: strips across, cut where a shaft lies
        cuts = [-HALF, -11.0, 0.5, 11.5, HALF]
        for z0, z1 in zip(cuts, cuts[1:]):
            edges = [13.6, *np.sort(r.uniform(-2.5, 2.5, 3) + (25.0, 36.5, 48.0)), 58.5]
            for x0, x1 in zip(edges, edges[1:]):
                shape = rect(z0 + 0.15, z1 - 0.15, *sorted((s * (x0 + 0.15), s * (x1 - 0.15))))
                if any(abs(p - (z0 + z1) / 2) < w + (z1 - z0) / 2 and abs(q - s * (x0 + x1) / 2) < w + (x1 - x0) / 2 for p, q, w in holes):
                    pieces(g, shape, holes, r)
                    continue
                high = float(r.uniform(-0.7, 0.3))
                layered = r.random() < 0.45
                cladding(g, F, shape, high, BLACK, base=-3.0, soft=0.22, layer=1.2 if layered else 0.0, shade=tone(r))
                if r.random() < 0.22:
                    finekit.dress(g, F, (z0 + z1) / 2, s * (x0 + x1) / 2, *r.uniform(4.5, 7, 2), 1.2, high + (0.3 if layered else 0),
                                  codes=(BLACK, BLACK, BRONZE), metal=BARE, kinds=("terrace", "ribs", "terrace"))  # fmt: skip
        well(g, a, b, half, kind)
        machine(g, *spare)
        # Edge under the walls: a tray of cables, a rail and small lamps
        along(g, s * 61.0, -HALF, HALF, [(-1.9, -3), (-1.9, 0.2), (-1.6, 0.5), (-1.3, 0.5), (-1.2, -0.5), (1.6, -0.5), (1.7, 0.5), (2.2, 0.5), (3.6, -0.6),
                                         (3.6, -3)], wear=0.4)  # fmt: skip
        for x, q in ((60.4, 0.32), (61.2, 0.42), (62.1, 0.28)):
            duct(g, [(s * x, -0.5 + q * 0.7, -HALF), (s * x, -0.5 + q * 0.7, HALF)], q, 6, (BARE, BRONZE, BLACK)[int(x * 5) % 3], seen=UP)
        for z in np.arange(-HALF + 3.75, HALF, 7.5):
            bar(g, F, z, *sorted((s * 59.6, s * 62.9)), 0.9, -0.6, 0.62, BLACK, ends=False)
        for x in (17.4, 55.4):  # rails for the machines that serve the trench
            along(g, s * x, -HALF, HALF, [(-0.7, -1), (-0.7, 0.4), (-0.25, 0.55), (-0.25, 0.95), (0.25, 0.95), (0.25, 0.55), (0.7, 0.4), (0.7, -1)], BARE,
                  codes=[BLACK, BLACK, BARE, BARE, BARE, BLACK, BLACK], cap=HIDDEN)  # fmt: skip
        # Chevrons that point to the next reactor
        for k in range(2):
            z = -8 + 14 * k
            shape = [(z + dz, s * x) for x, dz in ((18.8, 0), (18.8, 1.8), (24.3, 5.0), (24.3, 3.2))]
            plate(g, F, shape, [(0, -0.6, 0), (0, 0.72, 0.4), (0.18, 0.72, 0.4), (0.22, 0.55, 0)], BLACK, fill_code=STRIP, emit=0.6)
    seam(g, HALF)


def pieces(g, shape, holes, r):
    """A plate of the deck beside a shaft: what is left of it on the four sides of the hole."""
    (a0, b0), (a1, b1) = bounds(shape)
    a, b, h = min(holes, key=lambda q: abs(q[0] - (a0 + a1) / 2) + abs(q[1] - (b0 + b1) / 2))
    lo, hi = max(a0, a - h), min(a1, a + h)
    for p0, p1, q0, q1 in ((a0, a - h, b0, b1), (a + h, a1, b0, b1), (lo, hi, b0, b - h), (lo, hi, b + h, b1)):
        if p1 - p0 > 0.8 and q1 - q0 > 0.8:
            cladding(g, F, rect(p0, p1, q0, q1), float(r.uniform(-0.6, 0.25)), BLACK, base=-3.0, soft=0.2, shade=tone(r))


def machine(g, a, b):
    """Pump on a base in the floor, with its feeds: something round among all the plates."""
    recess(g, F, rect(a - 4.4, a + 4.4, b - 4.4, b + 4.4), ((0.8, 0.5),), 1.9, BLACK, BLACK, MACHINERY, proud=0.3, edge=0.15)
    lathe(g, [(-1.9, 2.8), (0.1, 2.6), (0.35, 2.8), (0.8, 2.4), (1.4, 1.9), (1.8, 0.8)], upright(F.m, a, b), 14, codes=[BLACK, BRONZE, BRONZE, BLACK, BLACK],
          wear=[0, 0.4, 0.5, 0.3, 0.3, 0.3], cap=(False, True))  # fmt: skip
    duct(g, [F.place(a - 2.6, b, -0.7), F.place(a - 2.6, b + 4.2, -0.7)], 0.6, 8, BARE, seen=UP)
    duct(g, [F.place(a + 1.4, b, 0.4), F.place(a + 3.0, b, 0.4), F.place(a + 3.0, b, -2.0)], 0.5, 8, BRONZE)
    glow(g, F, rect(a + 0.6, a + 2.2, b - 3.3, b - 2.6), -1.8, 0.7)


def seam(g, a):
    """Cross duct between two modules, under bars."""
    for s in (1, -1):
        b0, b1 = sorted((s * 13.6, s * 58.6))
        for q in (-0.7, 0.7):
            duct(g, [F.place(a + q, b0, -1.3), F.place(a + q, b1, -1.3)], 0.45, 8, BARE if q < 0 else BRONZE, seen=UP)
        for b in np.linspace(b0 + 3, b1 - 3, 5):
            post(g, F, a - 2.1, a + 2.1, b, 0.8, -1.4, 0.2, BLACK, ends=False)


def floor_reactor():
    """Where a reactor stands: mains from both walls, a stepped socket that is finished without it."""
    g = model.part("floor_r")
    for s in (1, -1):
        plate(g, F, rect(-HALF, HALF, *sorted((s * 8.8, s * (WALL + 14)))), [(0, -3.6, 0), (0, -2.8, 0)], MACHINERY, tone=0.35)
    plate(g, F, rect(-HALF, HALF, -9, 9), [(0, -4, 0), (0, -3.0, 0)], MACHINERY)
    ring = upright(F.m, 0, 0)
    lathe(g, [(-3.0, 24.6), (0.0, 24.4), (0.5, 23.9), (0.5, 22.6), (0.9, 22.3), (1.5, 21.9), (1.5, 19.6), (2.0, 19.2), (3.0, 18.6), (3.4, 18.0), (3.4, 13.8),
              (3.1, 13.2)], ring, 36,
          codes=[BLACK, BRONZE, BLACK, BLACK, BRONZE, BLACK, BLACK, BLACK, BRONZE, BLACK, BRONZE],
          wear=[0, 0.4, 0.6, 0.3, 0.3, 0.6, 0.2, 0.2, 0.4, 0.6, 0.3, 0.6], cap=(False, False), tone=0.5)  # fmt: skip
    for k in range(16):
        t = 2 * math.pi * (k + 0.5) / 16
        d, w = vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t))
        at = elevation(d * 20.75 + UP * 1.5, UP, d)
        if k % 2:
            cladding(g, at, rect(-1.1, 1.1, -3.2, 3.2), 0.55, BRONZE, soft=0.2, layer=0.4, second=BLACK, shade=tone(rng, 0.6))
        else:
            slit(g, at, 0, 0, 5.4, 0.9, across=True, high=0.25, frame=0.45)
        rod(g, d * 22.9 + w * 2.4 + UP * 0.3, d * 22.9 + w * 2.4 + UP * 1.1, 0.4, BARE, 6)
    # The pit under it, with torn feeds around a dull glow
    lathe(g, [(-2.9, 0), (-2.9, 13.4), (3.2, 13.4), (2.6, 12.6), (1.2, 12.4), (1.0, 11.9), (-1.0, 11.7), (-1.3, 10.9), (-2.2, 10.4), (-2.4, 7.0), (-2.6, 0)],
          ring, 24, codes=[HIDDEN, HIDDEN, BRONZE, HOT, HOT, MACHINERY, MACHINERY, MACHINERY, MACHINERY, STRIP],
          wear=[0, 0, 0.6, 0.8, 0.5, 0.5, 0.4, 0.4, 0, 0, 0], emit=[0] * 9 + [0.05, 0.3], cap=(False, False))  # fmt: skip
    for k in range(6):  # grate over the glow
        t = math.pi * k / 6
        slab(g, (15.6, 0.5, 0.45), move(0, -1.9 + 0.02 * k, 0) @ rotate("y", math.degrees(t)), BLACK)
    lathe(g, [(-2.2, 3.4), (-1.5, 3.2), (-1.5, 2.4), (-2.0, 2.2)], ring, 20, BLACK, wear=[0.3, 0.5, 0.5, 0.2], cap=(False, False))
    for k in range(9):
        t = 2 * math.pi * k / 9 + 0.3
        d = vec(math.cos(t), 0, math.sin(t))
        duct(g, [d * 12.2 + UP * 0.6, d * 9.8 + UP * (1.6 + (k % 3) * 0.8), d * (8.4 - k % 2) + UP * (2.8 + (k % 3))], 0.75, 8, (BRONZE, BARE, HOT)[k % 3],
             ends=True, seen=UP)  # fmt: skip
    for s in (1, -1):
        for z in (-10.5, 10.5):
            duct(g, [(s * 65.5, 3.0, z), (s * 60, -0.9, z), (s * 34, -0.9, z), (s * 19, -0.9, z * 0.68)], 3.5, 10, BLACK, collars=0, seen=UP)
            for x in (54, 44, 34):
                turned(g, [(-1.4, 3.5), (-1.3, 3.95), (-0.8, 4.3), (0.8, 4.3), (1.3, 3.95), (1.4, 3.5)], look((s * x, -0.9, z), (1, 0, 0)), 16, UP,
                       codes=[BLACK, BRONZE, BRONZE, BRONZE, BLACK], wear=[0, 0.4, 0.6, 0.6, 0.4, 0], cap=(False, False))  # fmt: skip
            windings(g, look((0, -0.9, z), (1, 0, 0)), 3.5, *sorted((s * 36.8, s * 41.3)), 3, 0.5, 14, BLACK, seen=UP)
            for x0, x1 in ((28.5, 33), (35, 43), (45, 53)):
                slab(g, (x1 - x0, 1.2, 1.5), move(s * (x0 + x1) / 2, 2.2, z), BLACK)
                glow(g, F, rect(z - 0.4, z + 0.4, *sorted((s * (x0 + 0.5), s * (x1 - 0.5)))), 2.84, 1.0, STRIP)
        for a0, a1 in ((-HALF, -15.6), (-5.6, 5.6), (15.6, HALF)):
            for x0, x1 in ((26.5, 42.0), (42.6, 58.6)):
                a = (a0 + a1) / 2
                shape = rect(a0 + 0.15, a1 - 0.15, *sorted((s * x0, s * x1)))
                cladding(g, F, shape, float(rng.uniform(-0.5, 0.2)), BLACK, base=-3.0, soft=0.22, layer=1.2, shade=tone(rng))
                if (x0 < 40) == (a0 > -10):
                    finekit.dress(g, F, a, s * (x0 + x1) / 2, 9.5, min(5.0, a1 - a0 - 1.5), 1.6, 0.35, codes=(BLACK, BRONZE), kinds=("terrace", "ribs"),
                                  turn=0)  # fmt: skip
        for a0, a1 in ((-HALF, -15.6), (-5.6, 5.6), (15.6, HALF)):
            cladding(g, F, rect(a0, a1, *sorted((s * 59.0, s * 64.6))), 0.4, BLACK, base=-3, soft=0.2)
        for z in (-1, 1):
            shape = [(z * HALF, s * 13.4), (z * HALF, s * 25.8), (z * 12.0, s * 25.8), (z * 18.2, s * 18.6), (z * 21.4, s * 13.4)]
            cladding(g, F, shape, 0.5, BLACK, base=-3, soft=0.25, layer=0.8, shade=tone(rng))
    for z in (-1, 1):  # where the channel of the next module ends
        lining(g, [(x, y, z * (HALF - 0.05)) for x, y in ((-9, -6.6), (9, -6.6), (9, 0.4), (-9, 0.4))], (0, 0, z), STONE, (4, 2))


def floors():
    floor_plain("floor_a", 1, {1: (-6.0, 34.0, "fan"), 2: (12.0, 48.5), -1: (7.5, -40.0, "rooms"), -2: (-14.5, -31.0)})
    floor_plain("floor_b", 2, {1: (5.0, 42.0, "pipes"), 2: (-13.5, 30.5), -1: (-7.0, -33.0, "fan"), -2: (13.5, -46.5)})
    floor_reactor()
    for name in ("floor_a", "floor_b", "floor_r"):
        counted(model.parts[name], name)
    seen = {}
    for i in range(19):
        z = -390 + STEP * i
        kind = "r" if z in REACTORS else "ab"[i % 2]
        m = move(0, 0, z)
        name = f"floor_{kind}"
        if kind not in seen:
            seen[kind] = m
            HOME[name] = m
        else:
            n = sum(1 for k in model.copies if k.startswith(name)) + 2
            model.copy(f"{name}_{n}", name, m @ np.linalg.inv(seen[kind]))


# --- ends of the trench ---------------------------------------------------------------------


def mouth():
    """First 37 m of the wall: a gate of light, so that the way in can be seen from far away."""
    g = model.part("mouth")
    # Runs from z -18.75 to 18.75 and is the same in both directions
    plate(g, W, rect(-0.5, HIGH, -18.75, 18.75), [(0, -10.5, 0), (0, -10, 0)], MACHINERY, tone=0.35)
    for i, b in enumerate((-14.0, -4.7, 4.7, 14.0)):
        outer = i in (0, 3)
        out = 0.9 if outer else 0.1
        light_pier(g, W, b, 3.0, out, 10, -0.5, 100.4, (15, 83), 1.5, clasps=10, groove=0.6, bands=1)
        pier(g, W, cut_plan(b, 3.4, out + 0.3, 0.9, 10), [(-0.5, 0.5), (7.0, 0.5), (8.0, 0.1), (11.5, 0.1), (12.5, -0.6)],
             codes=[BLACK, BRONZE, BLACK, BRONZE])  # fmt: skip
        pier(g, W, cut_plan(b, 3.4, out + 0.3, 0.9, 10), [(86.0, -0.6), (87.0, 0.1), (89.0, 0.1), (92.0, 0.7), (93.0, 0.7), (93.3, 0.45), (98.8, 0.45),
                                                          (99.3, 0.7), (100.6, 0.7)],
             codes=[BRONZE, BLACK, BLACK, BRONZE, BRONZE, BLACK, BRONZE, BRONZE])  # fmt: skip
        cladding(g, W, rect(93.8, 98.4, b - 2.2, b + 2.2), 0.3, BRONZE, out=out + 0.7, soft=0.2, layer=0.7, second=BLACK, shade=tone(rng, 0.6))
        cladding(g, W, rect(1.2, 6.2, b - 2.4, b + 2.4), 0.3, BLACK, out=out + 0.75, soft=0.2, layer=0.7, second=BRONZE, shade=tone(rng))
    for b in (-9.35, 0, 9.35, -17.9, 17.9):  # between them a ladder of lit niches
        half = 1.9 if abs(b) < 10 else 0.9
        for i, a in enumerate(np.arange(4, 92, 8.0)):
            deep = -3.2 if i % 2 else -4.2
            cladding(g, W, rect(a - 3.8, a + 3.8, b - half, b + half), 0.0, STONE, base=-3, out=deep, soft=0.2, shade=tone(rng))
            if half > 1:
                level = float(rng.uniform(0.35, 0.9))
                glow(g, W, rect(a - 0.6, a + 1.1, b - 0.9, b + 0.9), deep + 0.06, (level * 0.5, level))
                bar(g, W, a + 1.7, b - 1.6, b + 1.6, 0.5, deep, deep + 1.4, BLACK)
        bar(g, W, 95.5, b - half - 1, b + half + 1, 9.6, -6, -1.4, BLACK)
    HOME["mouth"] = move(0, 0, -431.25)
    model.copy("mouth_2", "mouth", place(-431.25, True) @ np.linalg.inv(HOME["mouth"]))
    # The last rib at the far end
    e = model.part("end_rib")
    b = -444.1
    light_pier(e, W, b, 5.4, -0.2, 9.5, -0.5, 100.4, (16, 80), 2.0, clasps=10, cut=1.4, groove=0.6, bands=2)
    pier(e, W, cut_plan(b, 5.4, 0.2, 1.4, 9.5), [(-0.5, 0.45), (10.0, 0.45), (11.0, 0), (13.5, 0), (14.4, -0.5)], codes=[BLACK, BRONZE, BLACK, BRONZE])
    pier(e, W, cut_plan(b, 5.4, 0.2, 1.4, 9.5), [(82.5, -0.5), (83.5, 0), (88.5, 0.45), (98.8, 0.45), (100.4, 0.45)], codes=[BRONZE, BLACK, BLACK, BRONZE])
    for a0, a1 in ((1.5, 9.0), (90.0, 97.8)):
        cladding(e, W, rect(a0, a1, b - 4.0, b + 4.0), 0.4, BLACK, out=0.6, soft=0.25, layer=1.0, second=BRONZE, shade=tone(rng))
    model.copy("end_rib_2", "end_rib", move(0, 0, 444.1) @ rotate("y", 180) @ move(0, 0, -444.1))


FRONT = elevation((125, 0, -END), (0, 0, -1))  # one half of the front, b to the right from its middle


def facade():
    """West front of a cathedral of war: a great window in a stepped portal, tall bays full of lit
    storeys, buttresses with pinnacles, an arcade under the parapet."""
    g = model.part("facade")
    w = FRONT
    plate(g, w, rect(DEEP + 6, HIGH, -60, 60), [(0, -11.5, 0), (0, -11, 0)], MACHINERY, tone=0.35)
    inner, outer = 24.0, 53.6
    # Plinth: battered armour, blind arches over it
    course(g, w, 0, [(-60, 0), (60, 0)], [(-64.6, -11), (-64.6, -7.0), (-58.6, 0.5), (-58, 0.9), (-49.5, 1.5), (-48.6, 1.0), (-48.2, 0.3), (-47.4, 0.0),
                                          (-47.4, -3)], BLACK,
           codes=[BLACK, BLACK, BRONZE, BLACK, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN, broad=2.0)  # fmt: skip
    for i, b in enumerate(np.linspace(-50, 50, 6)):
        cladding(g, w, rect(-56.6, -50.6, b - 8.6, b + 8.6), 0.6, BLACK, out=1.1, soft=0.4, layer=1.4, shade=tone(rng))
    for b, wide, half in ((-38.8, 11.5, 9.6), (-13.0, 9.4, 6.5), (0.0, 9.4, 6.5), (13.0, 9.4, 6.5), (38.8, 11.5, 9.6)):
        hole = ogive(wide, 34.5, None, 4, -44.5, b)
        pierced(g, w, -47.4, -5.0, b - half, b + half, hole, 0.0, shade=tone(rng, 0.45, 0.12))
        recess(g, w, hole, ((1.4, 1.6),), 3.4, BLACK, BRONZE if wide > 10 else BLACK, MACHINERY, proud=0.35)
        rooms(g, w, rng, -22.0, b - wide * 0.3, b + wide * 0.3, 3.0, 2.2, 0.75, (0.2, 0.7), out=-2.4, deep=0.9)
        rooms(g, w, rng, -29.0, b - wide * 0.3, b + wide * 0.3, 3.0, 2.2, 0.55, (0.2, 0.7), out=-2.4, deep=0.9)
        cladding(g, w, rect(-42.6, -33.6, b - wide * 0.31, b + wide * 0.31), 0.5, BLACK, out=-3.2, soft=0.3, layer=0.8, second=BRONZE if b == 0 else BLACK,
                 shade=tone(rng))  # fmt: skip
    # Belt that runs round the buttresses, with a line of light in it
    walk = [(-60, 0)]
    for b, half, out in ((-outer, 5.4, 2.0), (-inner, 4.0, 1.6), (inner, 4.0, 1.6), (outer, 5.4, 2.0)):
        walk += [(b - half, 0), (b - half, out), (b + half, out), (b + half, 0)]
    walk = [(-60, 0), *[p for p in walk[1:] if abs(p[0]) < 59.9], (60, 0)]
    course(g, w, 0, walk, [(-5.0, -1), (-5.0, 0.1), (-4.0, 0.9), (-2.2, 1.2), (-2.0, 0.7), (-1.0, 0.7), (-0.8, 1.2), (0.7, 1.5), (1.3, 1.5), (2.0, 0.6),
                           (2.0, -1)], BRONZE,
           codes=[BLACK, BRONZE, BRONZE, RUBBER, BLACK, BRONZE, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN, broad=2.6)  # fmt: skip
    for b0, b1 in ((-48, -28.6), (-19.4, 19.4), (28.6, 48)):
        for q0, q1 in zip(*(np.linspace(b0, b1, 1 + round((b1 - b0) / 6.4))[k] for k in (slice(None, -1), slice(1, None)))):
            glow(g, w, rect(-1.95, -1.05, q0 + 0.2, q1 - 0.2), 0.74, 0.95, STRIP)
    # The great window
    hole = ogive(33.0, 61.0, 30.0, 7, 3.0)
    pierced(g, w, 2.0, 67.0, -20.0, 20.0, hole, 0.0, shade=0.45)
    lancet(g, w, 3.0, 0, 33.0, 61.0, rng, 4, 6.2, ((1.7, 1.2), (1.5, 1.3), (1.4, 1.3), (1.1, 1.4)), 6.5, emit=(0.3, 0.62), bars=0.9, steps=7, rise=30.0,
           proud=0.9)  # fmt: skip
    rose = upright(w.m, 41.0, 0, -5.2)
    lathe(g, [(-0.6, 4.6), (0.5, 4.7), (0.8, 5.1), (0.8, 5.7), (0.4, 6.1), (-0.6, 6.2)], rose, 32, BRONZE, codes=[STONE, BRONZE, BRONZE, BRONZE, BLACK],
          wear=[0, 0.4, 0.6, 0.6, 0.4, 0], cap=(False, False))  # fmt: skip
    for k in range(8):
        t = math.pi * (k + 0.5) / 4
        c = w.place(41.0, 0, -5.2)
        d = w.m[:3, 0] * math.cos(t) + UP * math.sin(t)
        rod(g, c + d * 1.4, c + d * 4.8, 0.34, BLACK)
        rod(g, c + d * 6.0, c + d * 9.6, 0.4, BLACK, end=0.25)
    lathe(g, [(-0.4, 1.7), (0.5, 1.6), (0.9, 1.1), (0.9, 0)], rose, 16, BRONZE, wear=[0, 0.5, 0.5, 0.3], cap=(False, False))
    for s in (1, -1):  # tall bays beside it
        b = s * 38.4
        hole = ogive(15.6, 59.5, None, 5, 4.0, b)
        pierced(g, w, 2.0, 67.0, b - 10.0, b + 10.0, hole, 0.0, shade=0.5)
        recess(g, w, hole, ((1.0, 1.2), (0.8, 1.0)), 4.6, BLACK, BRONZE, BLACK, proud=0.5)
        for i in range(7):
            a = 8.4 + 6.5 * i
            rooms(g, w, rng, a, b - 5.0, b + 5.0, 3.2, 2.6, 0.72, (0.2, 0.9), out=-3.9, deep=0.6, warm=0.35)
            course(g, w, a - 2.2, [(b - 5.8, -4.6), (b + 5.8, -4.6)], [(-0.5, -0.2), (-0.5, 0.8), (-0.1, 1.5), (0.1, 1.5), (0.1, -0.2)],
                   BRONZE if i % 4 == 0 else BLACK)  # fmt: skip
    # Buttresses with the great lights, and pinnacles on them
    for b in (-outer, outer):
        light_pier(g, w, b, 5.4, 2.0, 9, -57.5, 101, (5, 77), 2.2, clasps=11, cut=1.4, groove=1.6, bands=1)
        pier(g, w, cut_plan(b, 5.4, 2.2, 1.4, 9), [(-57.8, 0.9), (-46, 0.9), (-44.8, 0.3), (-12, 0.3), (-10.5, 0)], codes=[BLACK, BRONZE, BLACK, BRONZE])
        cladding(g, w, rect(-41, -14, b - 3.4, b + 3.4), 0.5, BLACK, out=2.5, soft=0.35, layer=1.3, second=BRONZE, shade=0.5)
        pier(g, w, cut_plan(b, 5.4, 2.1, 1.4, 9), [(80, -0.4), (81, 0.2), (86, 0.2), (90, 0.9), (91, 1.2), (92, 1.2), (92.4, 0.9), (100, 0.9), (101, 1.3),
                                                   (103, 1.3), (104, 0.4)],
             codes=[BRONZE, BLACK, BLACK, BRONZE, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BLACK])  # fmt: skip
        lancet(g, w, 92.8, b, 4.6, 6.8, rng, 2, 9, ((0.6, 0.5),), 0.2, out=3.05, emit=(0.6, 0.9), light=LAMP, bars=0.4, steps=3)
        spire(g, w, b, -3.2, 103.6, 3.4, 17.5)
    for b in (-inner, inner):
        light_pier(g, w, b, 4.0, 1.6, 9, -57.5, 71, (5, 62), 1.4, clasps=8, cut=1.1, bands=1)
        pier(g, w, cut_plan(b, 4.0, 1.8, 1.1, 9), [(-57.8, 0.9), (-46, 0.9), (-44.8, 0.3), (-12, 0.3), (-10.5, 0)], codes=[BLACK, BRONZE, BLACK, BRONZE])
        lancet(g, w, -41, b, 4.2, 27, rng, 2, 4.4, ((0.7, 0.6),), 0.25, out=2.05, emit=(0.3, 0.8), bars=0.4, steps=3, lit=0.8)
        pier(g, w, cut_plan(b, 4.0, 1.7, 1.1, 9), [(63.6, -0.2), (64.6, 0.4), (68.4, 0.4), (69.2, 0.9), (70.6, 0.9), (75.0, -1.6, 1.4)],
             codes=[BRONZE, BLACK, BRONZE, BRONZE, BLACK])  # fmt: skip
        spire(g, w, b, -0.6, 73.0, 1.7, 13.0, sides=6)
    # Arcade, corbels, parapet
    course(g, w, 67.5, [(-48, 0), (48, 0)], [(-0.8, -5), (-0.8, 0.3), (-0.2, 1.0), (0.8, 1.2), (1.4, 0.6), (1.4, -5)], BRONZE,
           codes=[BLACK, BRONZE, BRONZE, BRONZE, BLACK], cap=HIDDEN)  # fmt: skip
    arcade(g, w, 69.0, 84.4, -48, 48, 7.4, 4.2, rng, out=0.1, lit=0.75, emit=(0.3, 0.8), parapet=0.17)
    course(g, w, 0, [(-48, 0), (48, 0)], [(84.3, -5), (84.3, 0.3), (84.9, 0.5), (85.4, 0.1), (91.6, 0.1), (91.6, -5)], BLACK,
           codes=[STONE, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN)  # fmt: skip
    corbels(g, w, 92.0, -47.4, 47.4, 6.8, 2.3, 5.8, 1.3, BLACK, out=0.0, trim=BRONZE, lights=0.7, rng=rng)
    course(g, w, 0, [(-48.4, 0), (48.4, 0)], [(91.7, -6), (91.7, 2.2), (92.4, 2.7), (93.2, 2.7), (93.6, 2.3), (99.0, 2.3), (99.4, 2.7), (100.4, 2.7),
                                              (100.8, 2.2), (100.8, -6)], BLACK,
           codes=[STONE, BRONZE, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BRONZE, BLACK], cap=HIDDEN)  # fmt: skip
    for b in np.linspace(-37.5, 37.5, 4):
        cladding(g, w, rect(94.2, 98.4, b - 10.6, b + 10.6), 0.35, BLACK, out=2.25, soft=0.2, layer=0.9, second=BLACK, shade=tone(rng))
    battlement(g, w, 100.8, -47.6, 47.6, 6.4, 2.4, 0.9, 2.3, trim=BRONZE)
    for name, m in (("facade_2", move(-250, 0, 0)), ("facade_3", rotate("y", 180)), ("facade_4", rotate("y", 180) @ move(-250, 0, 0))):
        model.copy(name, "facade", m)


def sill():
    """Under the mouth: a ram with arrows of light that lead in, gun decks at either side of it."""
    g = model.part("sill")
    w = elevation((0, 0, -END), (0, 0, -1))
    path = [(-WALL, -0.6), (-27, 1.2), (-22, 1.7), (22, 1.7), (27, 1.2), (WALL, -0.6)]
    course(g, w, 0, path, [(-64.6, -12), (-64.6, -8.0), (-58.6, -0.5), (-58, 0.0), (-48, 0.9), (-47, 0.9), (-46.4, 0.2), (-45, 0.0), (-45, -9)], BLACK,
           codes=[BLACK, BLACK, BRONZE, BLACK, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN, broad=2.4)  # fmt: skip
    course(g, w, 0, path, [(-7.0, -9), (-7.0, 0.2), (-6.4, 0.8), (-5.4, 1.1), (-5.0, 0.7), (-3.6, 0.7), (-3.0, 1.2), (-1.0, 1.2), (-0.4, 0.8), (0.5, 0.3),
                           (0.5, -9)], BLACK,
           codes=[STONE, BRONZE, BRONZE, BLACK, BLACK, BRONZE, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN, broad=2.4)  # fmt: skip
    plate(g, w, rect(-46, -6, -WALL, WALL), [(0, -8.5, 0), (0, -8, 0)], MACHINERY, tone=0.35)
    pier(g, w, [(-27.5, -9), (-27.5, 0.6), (-22, 1.7), (22, 1.7), (27.5, 0.6), (27.5, -9)], [(-45.4, 0), (-6.6, 0)])
    for i in range(4):  # arrows on shields that lie over one another
        a = -40.0 + 8.4 * i
        for s in (1, -1):
            wide = 19.5 - 1.2 * i
            shield = [(a - 0.8, s * 0.2), (a + 4.6, s * 0.2), (a + 4.6 - wide * 0.42, s * wide), (a - 0.8 - wide * 0.42 + 2.0, s * wide), (a - 0.8, s * 3)]
            shield = [(max(x, -45), y) for x, y in shield]
            cladding(g, w, shield, 0.5, BLACK, out=1.5 + 0.1 * i, soft=0.25, shade=0.35 + 0.12 * i)
            reach = 15 - 2 * i
            arrow = [(a, s * 0.5), (a + 2.6, s * 0.5), (a + 2.6 - 0.4 * reach, s * reach), (a - 0.4 * reach, s * reach)]
            plate(g, w, arrow, [(0, 1.5, 0), (0, 2.6 + 0.1 * i, 0.4), (0.3, 2.6 + 0.1 * i, 0.4), (0.36, 2.3 + 0.1 * i, 0)], BRONZE, fill_code=STRIP,
                  emit=0.4 + 0.18 * i)  # fmt: skip
    for s in (1, -1):
        side = elevation(w.place(0, s * 46.2, 0.3), vec(s * 0.0473, 0, -1))
        for b, half in ((-14.0, 4.7), (0.0, 9.3), (14.0, 4.7)):
            if half < 5:
                hole = ogive(7.4, 35.0, None, 4, -43.5, b)
                pierced(g, side, -45.4, -6.6, b - half, b + half, hole, 0.0, base=-1.0)
                recess(g, side, hole, ((0.7, 0.8), (0.5, 0.7)), 3.4, BLACK, BRONZE, BLACK, proud=0.4)
                for a in (-37.8, -31.8, -25.8, -19.8):
                    rooms(g, side, rng, a, b - 2.1, b + 2.1, 2.8, 2.1, 0.75, (0.25, 0.85), out=-2.6, deep=0.6)
                continue
            for a in (-35.6, -16.4):
                cladding(g, side, rect(a - 9.4, a + 9.4, b - half + 0.2, b + half - 0.2), 0.0, BLACK, base=-2, soft=0.35, layer=1.3, shade=tone(rng))
                casemate(g, side, a, b, 11.5, 10.5, out=0.4, reach=2.6)
    model.copy("sill_2", "sill", rotate("y", 180))


def threshold():
    """Floor of the mouth: the 37 m before the first module, and the 7 m behind the last one."""
    g = model.part("threshold")
    for a0, a1 in ((-END, -412.5), (442.5, END)):
        for s in (1, -1):
            plate(g, F, rect(a0, a1, *sorted((s * 8.8, s * (WALL + 4)))), [(0, -3.6, 0), (0, -2.0, 0)], MACHINERY, tone=0.35)
        channel(g, a0 + 0.2, a1)
        curbs(g, a0, a1)
        cuts = np.linspace(a0, a1, 1 + max(1, round((a1 - a0) / 12.5)))
        for i, (z0, z1) in enumerate(zip(cuts, cuts[1:])):
            for s in (1, -1):
                for x0, x1 in ((13.6, 30.0), (30.2, 46.0), (46.2, 64.8)):
                    cladding(g, F, rect(z0 + 0.15, z1 - 0.15, *sorted((s * x0, s * x1))), float(rng.uniform(-0.2, 0.35)), BLACK, base=-2.2, soft=0.22,
                             layer=1.3 if (i + int(x0)) % 2 else 0.0, shade=tone(rng))  # fmt: skip
                    if rng.random() < 0.5:
                        finekit.dress(g, F, (z0 + z1) / 2, s * (x0 + x1) / 2, 7, 5, 1.2, 0.45, codes=(BLACK, BRONZE),
                                      kinds=("vent", "terrace", "ribs", "hatch"))  # fmt: skip
    for s in (1, -1):  # arrows beside the channel
        for i in range(4):
            z = -446 + 8.4 * i
            shape = [(z + 3.4, s * 14.6), (z + 6.0, s * 14.6), (z + 1.6, s * 22.5), (z - 1.0, s * 22.5)]
            plate(g, F, shape, [(0, -0.6, 0), (0, 0.8, 0.4), (0.25, 0.8, 0.4), (0.3, 0.6, 0)], BRONZE, fill_code=STRIP, emit=0.95 - 0.16 * i)


# --- outside --------------------------------------------------------------------------------

LONG = 75.0
SIDE = elevation((OUT - 1, 0, 0), (1, 0, 0))  # outer wall of the right half, b along z


def corners():
    """Keeps on the four corners. They give the block the outline of a castle, and flank the way in."""
    g = model.part("corner")
    x0, z0 = 164.0, -423.0
    faces = []
    for out, half, reach in (((0, 0, -1), 17.0, 22.5), ((1, 0, 0), 22.5, 17.0), ((0, 0, 1), 17.0, 22.5), ((-1, 0, 0), 22.5, 17.0)):
        faces.append((elevation(vec(x0, 0, z0) + vec(*out) * reach, out), half))
    core = tower([(99.6, octagon(15.4, 21, 3, x0, z0)), (124, octagon(14.6, 20, 3, x0, z0))])
    core.core(g, 0.0, BLACK, crisp=True)
    for i, (w, half) in enumerate(faces):
        inner = half - 3.2
        # Battered foot, windows between pilasters
        course(g, w, 99.6, [(-inner, 0), (inner, 0)], [(-0.5, -3), (-0.5, 0.6), (4.0, 0.2), (4.6, 0.5), (5.4, 0.5), (6.0, -0.6), (6.0, -3)], BLACK,
               codes=[BLACK, BLACK, BRONZE, BRONZE, BRONZE, BLACK], cap=HIDDEN)  # fmt: skip
        count = 3 if half < 20 else 4
        step = 2 * inner / count
        for k in range(count):
            b = -inner + step * (k + 0.5)
            hole = ogive(step * 0.62, 15.5, None, 2, 106.2, b)
            pierced(g, w, 105.4, 124, b - step / 2, b + step / 2, hole, -0.8, shade=tone(rng, 0.5, 0.12))
            lancet(g, w, 106.2, b, step * 0.62, 15.5, rng, 1, 3.6, ((0.6, 0.7),), 1.0, out=-0.8, emit=(0.35, 0.75), bars=0.5, steps=2, proud=0.35)
            if k:
                pier(g, w, cut_plan(b - step / 2, 0.75, 0.1, 0.35, 3), [(105, 0.2), (106.5, 0.2), (107, 0), (121, 0), (122, 0.4), (124, 0.4)],
                     codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK])  # fmt: skip
        # Machicolations and the fighting deck
        corbels(g, w, 127.4, -inner, inner, 5.4, 2.2, 4.4, 1.1, BLACK, out=-0.6, trim=BRONZE, lights=0.75, rng=rng)
        course(g, w, 0, [(-inner - 0.5, 0), (inner + 0.5, 0)], [(127.2, -4), (127.2, 1.4), (127.8, 1.9), (128.6, 1.9), (129.0, 1.5), (133.0, 1.5),
                                                                (133.4, 1.9), (134.0, 1.9), (134.3, 1.4), (134.3, -4)], BLACK,
               codes=[STONE, BRONZE, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BRONZE, BLACK], cap=HIDDEN, broad=3.0)  # fmt: skip
        cladding(g, w, rect(129.6, 132.6, -inner + 1.5, inner - 1.5), 0.3, BRONZE if i % 2 else BLACK, out=1.45, soft=0.2, layer=0.7, second=BLACK,
                 shade=tone(rng))  # fmt: skip
        battlement(g, w, 134.3, -inner, inner, 4.6, 1.9, 0.4, 1.5, trim=BRONZE)
        # Round turret at the corner
        c = w.place(0, half - 1.6, -1.6)
        m = look((c[0], 0, c[2]), UP, (0, 0, 1))
        turned(g, [(99.6, 4.0), (104.4, 3.9), (105.4, 3.9), (106, 3.3), (123.5, 3.1), (126.8, 4.3), (128.0, 4.3), (128.4, 4.0), (134.6, 4.3), (135.4, 4.3),
                   (135.6, 3.7), (143.5, 0.5), (144.2, 0.8), (145, 0.2), (147.6, 0.05)], m, 12, w.m[:3, 1] + w.m[:3, 0],
              codes=[BLACK, BRONZE, BRONZE, BLACK, BLACK, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BARE],
              wear=[0, 0.4, 0.6, 0.3, 0.2, 0.6, 0.6, 0.2, 0.4, 0.6, 0.4, 0.3, 0.6, 0.4, 0.3], cap=(False, False))  # fmt: skip
        for a in (112, 131):
            at = upright_wall(m, a, 45 + 90 * i, 3.2 if a < 120 else 4.0)
            slit(g, at, 0, 0, 3.4, 0.6, high=0.12, frame=0.25, emit=0.9)
    top = tower([(134.2, octagon(15.5, 21, 4, x0, z0)), (134.6, octagon(15.5, 21, 4, x0, z0))])
    top.core(g, 0.0, MACHINERY, crisp=True)
    # Upper house: a gallery of windows under a dome
    ring = look((x0, 0, z0), UP, (0, 0, 1))
    wide = (1.0, 1.3)
    lathe(g, [(134.4, 11.0), (136.4, 10.4), (137.2, 9.7), (137.2, 9.2), (141.6, 9.0), (141.6, 9.7), (142.4, 10.1), (143.2, 10.1), (143.6, 9.4)], ring, 24,
          codes=[BLACK, BRONZE, BLACK, RUBBER, STONE, BRONZE, BRONZE, BRONZE],
          wear=[0.2, 0.5, 0.5, 0, 0, 0.4, 0.6, 0.6, 0.4], cap=(False, False), squash=wide)  # fmt: skip
    for k in range(28):
        t0, t1 = (2 * math.pi * (k + q) / 28 for q in (0.12, 0.88))
        if math.sin(k * 0.9) > -0.55:
            corners_ = [vec(x0 + math.cos(t) * 9.35 * wide[0], a, z0 + math.sin(t) * 9.35 * wide[1]) for a,
                        t in ((137.9, t0), (137.9, t1), (140.9, t1), (140.9, t0))]  # fmt: skip
            level = float(rng.uniform(0.4, 1.0))
            shine(g, corners_, vec(math.cos((t0 + t1) / 2), 0, math.sin((t0 + t1) / 2)), (level * 0.5, level * 0.5, level, level))
    dome = [(143.4 + 6.0 * math.sin(t), 9.3 * math.cos(t)) for t in np.linspace(0, 1.32, 5)]
    lathe(g, [*dome, (149.6, 2.2), (151.4, 2.0), (151.8, 2.6), (152.6, 2.4), (153.4, 0.8)], ring, 24,
          codes=[BLACK] * 4 + [BRONZE, STONE, BRONZE, BRONZE, BLACK], wear=[0.1] * 5 + [0.5, 0.4, 0.6, 0.6, 0.3], cap=(False, True), squash=wide)  # fmt: skip
    for k in range(10):  # ribs of the dome
        t = 2 * math.pi * k / 10
        path = [vec(x0 + math.cos(t) * (r + 0.1) * wide[0], y + 0.1, z0 + math.sin(t) * (r + 0.1) * wide[1]) for y, r in dome]
        pipe(g, path, 0.28, 4, BRONZE)
    # Masts: the tall one is a lattice with cross arms, a radar turns its back on it
    base = vec(x0 - 4, 145.0, z0 - 5)
    lattice(g, base, base + UP * 22, 1.5, 0.35, 6, 0.2, BARE)
    rod(g, base + UP * 21.5, base + UP * 24, 0.14, BARE, 4, end=0.04)
    for y, half in ((9, 3.2), (14, 2.4), (18.5, 1.6)):
        for d in (vec(1, 0, 0), vec(0, 0, 1)):
            rod(g, base + UP * y - d * half, base + UP * y + d * half, 0.1, BARE, 4)
    saucer(g, look((x0 + 4.2, 149.6, z0 + 7), (0.75, 0.45, 0.5)), 3.4, sides=14)
    rod(g, (x0 + 3.4, 145.5, z0 + 6.4), (x0 + 3.6, 149, z0 + 6.6), 0.5, BLACK, 8)
    for x, z, h in ((5, -8, 12), (-5.5, 9, 15), (1.5, 11, 9)):
        rod(g, (x0 + x, 144.5, z0 + z), (x0 + x, 144.5 + h, z0 + z), 0.22, BLACK, 6, end=0.04)
    for i, m in enumerate((move(-328, 0, 0), rotate("y", 180), rotate("y", 180) @ move(-328, 0, 0))):
        model.copy(f"corner_{i + 2}", "corner", m)


def upright_wall(m, a, turn, radius):
    """Plane that touches a round tower around the upright axis of `m`."""
    d = m[:3, 0] * math.cos(math.radians(turn)) + m[:3, 1] * math.sin(math.radians(turn))
    return elevation(m[:3, 3] + UP * a + d * radius, d)


def outside():
    """Sheer outer wall, 75 m of it: piers with lines of light, between them bays as deep as a house with
    storeys of windows; the other kind has a launch bay, conduits in niches and guns."""
    outer_wall("side_a", 5, (-24.0, 0.0, 24.0), 62)
    outer_wall("side_b", 6, (-14.5, 14.5), 44)
    for name in ("side_a", "side_b"):
        counted(model.parts[name], name)
    zs = [-412.5 + LONG * i for i in range(12)]
    for left in (False, True):
        for i, z in enumerate(zs):
            name = "side_a" if (i + left) % 2 == 0 else "side_b"
            m = place(z, left)
            if name not in HOME:
                HOME[name] = m
            else:
                n = sum(1 for k in model.copies if k.startswith(name)) + 2
                model.copy(f"{name}_{n}", name, m @ np.linalg.inv(HOME[name]))


def outer_wall(name, seed, piers, long):
    g, w, h = model.part(name), SIDE, LONG / 2
    r = np.random.default_rng(seed)
    launch = name == "side_b"
    for a0, a1, b0, b1 in ((DEEP + 14, 3.0, -h, h), (34.0, HIGH, -h, h), (3.0, 34.0, -h, -10.5),
                           (3.0, 34.0, 10.5, h)) if launch else ((DEEP + 14, HIGH, -h, h),):  # fmt: skip
        plate(g, w, rect(a0, a1, b0, b1), [(0, -8.5, 0), (0, -8, 0)], MACHINERY, tone=0.35)
    # Under the belt: a plinth that leans in towards the keel, heavy shields, gun ports
    lean = Face([w.place(DEEP + 15, -h, 0), w.place(DEEP + 15, h, 0), w.place(DEEP, h, -15), w.place(DEEP, -h, -15)], (1, -1, 0), UP)
    for q in (-18.75, 18.75):
        cladding(g, lean, rect(-9.8, 9.8, q - 18.5, q + 18.5), 0.7, BLACK, base=-1.2, soft=0.4, layer=1.8, shade=tone(r))
    course(g, w, 0, [(-h, 0), (h, 0)], [(-49.6, -8), (-49.6, 0.3), (-48.8, 1.0), (-47.4, 1.0), (-46.8, 0.3), (-46.8, -8)], BLACK,
           codes=[BLACK, BRONZE, BRONZE, BRONZE, BLACK], cap=HIDDEN)  # fmt: skip
    for i, q in enumerate((-25.0, 0.0, 25.0)):
        b0, b1 = q - 12.3, q + 12.3
        cladding(g, w, rect(-46.6, -28.2, b0, b1), 0.3, BLACK, base=-3, soft=0.35, layer=1.6 if i % 2 else 0.0, shade=tone(r))
        if i % 2 != launch:
            cladding(g, w, rect(-27.8, -7.4, b0, b1), 0.0, BLACK, base=-3, soft=0.3, shade=tone(r))
            for s in (1, -1):
                if launch or s > 0:
                    casemate(g, w, -17.6, q + s * 6.6, 9.6, 9.6, out=0.0, reach=2.4)
        else:
            rooms(g, w, r, -20.6, b0 + 1.0, b1 - 1.0, 3.4, 2.9, 0.6, (0.15, 0.75), out=-0.2, deep=0.7)
            cladding(g, w, rect(-17.8, -7.4, b0, b1), 0.1, BLACK, base=-3, soft=0.3, shade=tone(r))
            cladding(g, w, rect(-27.8, -23.4, b0, b1), 0.3, BRONZE, base=-3, soft=0.25, shade=tone(r))
    walk = [(-h, 0)]
    for b in piers:
        walk += [(b - 3.6, 0), (b - 3.6, 0.9), (b + 3.6, 0.9), (b + 3.6, 0)]
    course(g, w, 0, [*walk, (h, 0)], [(-7.2, -8), (-7.2, 0.2), (-6.2, 0.9), (-4.6, 1.1), (-4.0, 0.6), (-1.6, 0.6), (-1.0, 1.1), (0.2, 1.1), (0.8, 0.4),
                                      (0.8, -8)], BRONZE,
           codes=[STONE, BRONZE, BRONZE, BLACK, BLACK, BRONZE, BRONZE, BRONZE, BLACK], cap=HIDDEN, broad=2.6)  # fmt: skip
    # Piers with their light; it starts over the belt
    for b in piers:
        light_pier(g, w, b, 3.4, 1.4, 8, 0.4, 84, (6, 6 + long), 1.1, clasps=round(long / 10), cut=1.0, groove=0.6, bands=0)
        pier(g, w, cut_plan(b, 3.4, 1.5, 1.0, 8), [(-46.4, 0.3), (-44, 0.3), (-43, 0), (-9, 0), (-7.4, 0.3)], codes=[BLACK, BRONZE, BLACK, BRONZE])
        cladding(g, w, rect(-41, -11, b - 2.1, b + 2.1), 0.35, BLACK, out=1.5, soft=0.25, shade=tone(r))
    if launch:
        launch_bay(g, w, r)
        for s in (1, -1):
            conduits(g, w, s * 27.7, 9.5, r)
    else:
        for b in (-12.0, 12.0):
            tall_bay(g, w, b, 8.5, r)
        for s in (1, -1):
            b0, b1 = sorted((s * 27.5, s * h))
            for i, (a0, a1) in enumerate(((1.0, 30.0), (36.0, 48.0), (54.0, 70.0))):
                cladding(g, w, rect(a0, a1, b0, b1), 0.1, BLACK, base=-2.5, soft=0.3, layer=1.3 if i == 0 else 0.0, shade=tone(r))
                if i < 2:
                    rooms(g, w, r, a1 + 3.0, b0 + 1.0, b1 - 1.0, 4.0, 2.7, 0.75, (0.2, 0.85), out=-0.3, deep=0.7)
    # Gallery under the roof: corbels, a long window, the parapet, the slope of the roof
    corbels(g, w, 76.0, -h + 3.0, h - 3.0, 8.6, 2.0, 5.0, 1.3, BLACK, out=-0.4, trim=BRONZE)
    course(g, w, 0, [(-h, 0), (h, 0)], [(70.0, -8), (70.0, -0.4), (75.8, -0.4), (75.8, 1.2), (76.4, 1.6), (77.2, 1.6), (77.5, 1.2), (77.5, -8)], BLACK,
           codes=[BLACK, STONE, STONE, BRONZE, BRONZE, BRONZE, BLACK], cap=HIDDEN, broad=3)  # fmt: skip
    for q in (-18.75, 18.75):
        rooms(g, w, r, 79.6, q - 17.4, q + 17.4, 2.8, 4.2, 0.62, (0.25, 0.9), out=1.1, deep=0.8)
        post(g, w, 77.4, 82.2, q + 18.75, 1.4, -1, 1.7, BRONZE)
    course(g, w, 0, [(-h, 0), (h, 0)], [(81.6, -8), (81.6, 1.2), (82.0, 1.7), (83.0, 1.7), (83.4, 1.2), (85.6, 1.0), (86.2, 0.4), (86.2, -8)], BLACK,
           codes=[STONE, BRONZE, BRONZE, BRONZE, BLACK, BLACK, BLACK], cap=HIDDEN, broad=2.4)  # fmt: skip
    roof = Face([w.place(86, -h, 0), w.place(86, h, 0), w.place(HIGH + 1, h, -9), w.place(HIGH + 1, -h, -9)], (1, 0.6, 0), UP)
    for i, q in enumerate((-28.1, -9.4, 9.4, 28.1)):
        cladding(g, roof, rect(-8.6, 8.6, q - 8.8, q + 8.8), 0.5, BLACK, base=-1.4, soft=0.35, layer=1.6 if i % 2 else 0.0, shade=tone(r))
        if i % 2 == 0:
            dormer(g, roof, -1.0, q, r)
        bar(g, roof, 0, q + 8.9, q + 9.9, 17.6, -1, 0.9, BRONZE if i % 2 else BLACK)


def dormer(g, roof, a, b, r):
    """Vent with a hood on the slope of the roof."""
    foot = [(-2.6, -0.4, -4.0), (2.6, -0.4, -4.0), (2.6, -0.4, 4.0), (-2.6, -0.4, 4.0)]
    top = [(-2.1, 2.2, -3.6), (2.1, 2.2, -3.6), (2.1, 0.8, 4.0), (-2.1, 0.8, 4.0)]
    body = Body([foot, top], roof.spot(a, b, 0.5))
    body.core(g, 0, BLACK, tone(r))
    front = body.face(0, 0, UP)
    for q in (-0.5, 0.5):
        slab(g, (3.4, 0.5, 0.18), front.spot(q, 0, 0.1), BARE)


def tall_bay(g, w, b, half, r):
    """Pointed bay with seven storeys of windows behind its jambs."""
    hole = ogive(12.6, 63.0, None, 3, 4.0, b)
    pierced(g, w, 0.6, 70.2, b - half, b + half, hole, 0.0, shade=tone(r, 0.45, 0.12))
    recess(g, w, hole, ((1.5, 1.0),), 2.4, BLACK, BRONZE, BLACK, proud=0.45)
    for i in range(5):
        a = 9.6 + 9.2 * i
        rooms(g, w, r, a, b - 4.0, b + 4.0, 4.4, 2.7, 0.75, (0.2, 0.9), out=-1.7, deep=0.6)
        course(g, w, a - 3.2, [(b - 4.7, -2.4), (b + 4.7, -2.4)], [(-0.5, -0.2), (-0.5, 0.8), (-0.1, 1.5), (0.1, 1.5), (0.1, -0.2)],
               BRONZE if i % 2 == 0 else BLACK)  # fmt: skip


def conduits(g, w, b, half, r):
    """Niche with mains that climb the wall, a bridge for their keepers, guns over it."""
    recess(g, w, rect(2.4, 47.5, b - half + 0.4, b + half - 0.4), ((1.0, 1.0), (0.7, 0.8)), 6.0, BLACK, BRONZE, STONE, proud=0.4)
    see = w.m[:3, 1]
    for q, out, rad, code in ((-4.4, -3.4, 2.2, BLACK), (0.2, -4.4, 1.0, BRONZE), (4.4, -3.4, 2.2, BLACK)):
        duct(g, [w.place(3, b + q, out), w.place(47, b + q, out)], rad, 8, code, collars=1 if rad < 2 else 2, seen=see)
    for a in (13.0, 35.0):
        bar(g, w, a, b - half + 1.8, b + half - 1.8, 1.3, -6, -1.7, BLACK)
        for q in (-6.5, 0.6, 7.2):
            glow(g, w, rect(a + 1.6, a + 2.8, b + q - 0.7, b + q + 0.7), -5.9, float(r.uniform(0.5, 0.9)))
    cladding(g, w, rect(48.0, 58.4, b - half, b + half), 0.2, BLACK, base=-2.5, soft=0.35, layer=1.4, shade=tone(r))
    rooms(g, w, r, 61.4, b - half + 1.2, b + half - 1.2, 3.2, 2.8, 0.7, (0.2, 0.9), out=-0.3, deep=0.7)
    cladding(g, w, rect(64.2, 69.8, b - half, b + half), 0.0, BLACK, base=-2.5, soft=0.3, shade=tone(r))


def launch_bay(g, w, r):
    """Hangar mouth with its lamps on, and the control rooms over it."""
    recess(g, w, [(4.0, -9.8), (26.0, -9.8), (33.0, -5.5), (33.0, 5.5), (26.0, 9.8), (4.0, 9.8)], ((0.9, 1.0), (0.8, 1.0)), 5.0, BLACK, BRONZE, HIDDEN,
           proud=0.9, edge=0.2)  # fmt: skip
    hall(g, w, 9.2, 32.4, -4.6, -24.0, 4.4, 2, 1)
    course(g, w, 0, [(-9.4, 0), (9.4, 0)], [(1.4, -7), (1.4, 0.8), (2.4, 2.2), (3.6, 2.4), (4.2, 2.2), (4.6, 1.6), (4.6, -7)], BLACK,
           codes=[STONE, BRONZE, BRONZE, BRONZE, BLACK, BLACK])  # fmt: skip
    for q in np.linspace(-7.5, 7.5, 6):
        glow(g, w, rect(2.6, 3.4, q - 0.8, q + 0.8), 2.42, 0.9, STRIP)
    for s in (1, -1):
        slit(g, w, 17.0, s * 10.4, 20, 0.6, high=0.3, frame=0.3, over=-0.1, emit=1.0)
    cladding(g, w, rect(34.0, 36.4, -10.8, 10.8), 0.4, BRONZE, base=-3, soft=0.3, shade=0.5)
    for i in range(2):
        a = 41.4 + 8.6 * i
        rooms(g, w, r, a, -9.6, 9.6, 4.0, 2.8, 0.8, (0.25, 0.95), out=-0.4, deep=0.8, warm=0.4)
        cladding(g, w, rect(a + 2.9, a + 5.6, -10.8, 10.8), 0.0, BLACK, base=-3, soft=0.2, shade=tone(r))
    for s in (1, -1):
        cladding(g, w, rect(56.6, 69.8, *sorted((s * 0.2, s * 10.8))), 0.1, BLACK, base=-2.5, soft=0.35, layer=1.4, second=BRONZE if s > 0 else BLACK,
                 shade=tone(r))  # fmt: skip
        finekit.dress(g, w, 63.2, s * 5.5, 5.5, 7.5, 1.0, 0.5, codes=(BLACK, BRONZE), kinds=("terrace",), turn=0)


TOWERS = (-380, -120, 0, 130, 260, 390)  # gun towers stand at x +-92 there
ROOF = elevation((0, HIGH, 0), UP, (0, 0, 1))  # a along the fortress, b to the right


def decks():
    """Upper side: plain slabs where the guns stand, a strip of shafts, domes and vents beside them, a
    ridge of blockhouses and masts along the outer edge."""
    g = model.part("deck")
    w, h = ROOF, LONG / 2
    plate(g, w, rect(-h, h, WALL + 8, OUT - 8), [(0, -7, 0), (0, -6, 0)], MACHINERY, tone=0.35)
    # Lane of the guns: flat to within half a metre
    course(g, w, 0, [(74.6, 0), (76.8, 0)], [(-h, -2), (-h, 0.5), (h, 0.5), (h, -2)], BLACK, cap=BLACK, broad=1)
    for i, (z0, z1) in enumerate(((-h, -12.6), (-12.4, 12.4), (12.6, h))):
        cladding(g, w, rect(z0 + 0.1, z1 - 0.1, 77.2, 93.6), 0.1, BLACK, base=-2, soft=0.2, layer=2.0 if i == 1 else 0.0, rise=0.25, shade=tone(rng))
        cladding(g, w, rect(z0 + 0.1, z1 - 0.1, 94.0, 107.6), 0.2, BLACK, base=-2, soft=0.2, shade=tone(rng))
    trench = [(108.0, 0), (111.8, 0)]  # sunk mains between the lane and the machines
    for b in trench:
        course(g, w, 0, [(b[0] - 0.4, 0), (b[0] + 0.4, 0)], [(-h, -3), (-h, 0.35), (h, 0.35), (h, -3)], BLACK, cap=BLACK, broad=1)
    for x, y, r, code in ((109.2, -0.9, 0.7, BARE), (110.7, -0.9, 0.7, BRONZE)):
        duct(g, [w.place(-h, x, y), w.place(h, x, y)], r, 6, code, seen=UP)
    # The strip of machines
    line = 120.0
    cuts = np.linspace(-h + 5, h - 5, 8)
    slot = [(-h, -2), (-h, 0.3), (h, 0.3), (h, -2)]
    for b in (line - 1.2, line + 1.2):
        course(g, w, 0, [(b - 0.4, 0), (b + 0.4, 0)], slot, BLACK, cap=BLACK, broad=1)
    for a0, a1 in zip(cuts, cuts[1:]):
        glow(g, w, rect(a0 + 0.3, a1 - 0.3, line - 0.55, line + 0.55), 0.12, 0.7, STRIP)
    for i, (z0, z1) in enumerate(((-h, -14.0), (-13.8, 14.0), (14.2, h))):
        cladding(g, w, rect(z0 + 0.1, z1 - 0.1, 112.4, 118.2), 0.1, BLACK, base=-2, soft=0.2, shade=tone(rng))
        cladding(g, w, rect(z0 + 0.1, z1 - 0.1, 121.8, 126.2 if i != 1 else 146.4), 0.0, BLACK, base=-2, soft=0.2, shade=tone(rng))
    for a, kind in ((-24.0, "rooms"), (24.0, "fan")):
        light_court(g, a, 134.4, kind)
        for q in (-1, 1):
            cladding(g, w, rect(*sorted((a + q * 10.2, a + q * 13.3)), 126.6, 146.4), 0.1, BLACK, base=-2, soft=0.2, shade=tone(rng))
        cladding(g, w, rect(a - 10.0, a + 10.0, 142.6, 146.4), 0.1, BLACK, base=-2, soft=0.2, shade=tone(rng))
    # A dome between them, and vents
    m = upright(w.m, 0, 134.4)
    lathe(g, [(-0.2, 8.4), (0.6, 8.2), (0.8, 6.8), (1.8, 5.4), (2.35, 3.4), (2.4, 1.6), (2.4, 0)], m, 18, codes=[BRONZE, BLACK, BLACK, BLACK, BRONZE, LAMP],
          wear=[0.3, 0.6, 0.4, 0.1, 0.4, 0.4, 0], emit=[0, 0, 0, 0, 0, 0.5, 0.9], cap=(False, False))  # fmt: skip
    for k in range(6):
        t = 2 * math.pi * k / 6
        d = vec(math.cos(t), 0, math.sin(t))
        c = m[:3, 3]
        rod(g, c + d * 6.8 + UP * 0.85, c + d * 3.2 + UP * 2.2, 0.26, BRONZE, 4)
    for a, b, x, y, kind in ((-6.5, 115.3, 6.5, 4.4, "ribs"), (22.0, 115.3, 8.0, 4.4, "terrace")):
        finekit.dress(g, w, a, b, y, x, 1.6, 0.1, codes=(BLACK, BRONZE), kinds=(kind,), turn=0)
    ridge(g, w, h)
    counted(g, "deck")
    zs = [-412.5 + LONG * i for i in range(12)]
    for left in (False, True):
        for z in zs:
            m = place(z, left)
            if "deck" not in HOME:
                HOME["deck"] = m
            else:
                model.copy(f"deck_{sum(1 for k in model.copies if k.startswith('deck')) + 2}", "deck", m @ np.linalg.inv(HOME["deck"]))
    # Rings in the deck on which the gun towers turn
    s = model.part("socket_1")
    c = upright(w.m, TOWERS[0], 92.0)
    lathe(s, [(-0.2, 12.2), (0.4, 12.0), (0.55, 11.6), (0.55, 9.0), (0.3, 8.7), (0.3, 7.7), (0.45, 0)], c, 28,
          codes=[BLACK, BRONZE, BLACK, BRONZE, RUBBER, MACHINERY],
          wear=[0, 0.5, 0.6, 0.5, 0.3, 0, 0], cap=(False, False))  # fmt: skip
    for k in range(12):
        slab(s, (0.7, 0.35, 1.0), c @ rotate("z", 30 * k) @ move(10.2, 0, 0.5) @ rotate("x", 90), BRONZE)
    for i, (x, z) in enumerate([(92, z) for z in TOWERS] + [(-92, z) for z in TOWERS]):
        if i:
            model.copy(f"socket_{i + 1}", "socket_1", move(x - 92, 0, z - TOWERS[0]))


def light_court(g, a, b, kind):
    """Shaft in the roof with windows in its walls, a garden of machines or a fan at its foot."""
    x = recess(g, ROOF, rect(a - 9.8, a + 9.8, b - 7.6, b + 7.8), ((1.2, 0.8), (0.6, 0.5)), 5.6, BLACK, BRONZE, MACHINERY, proud=0.8, edge=0.18)
    foot = ROOF.moved(out=-5.6)
    if kind == "fan":
        m = upright(foot.m, a, b)
        lathe(g, [(0, 5.6), (1.6, 5.6), (1.9, 5.3), (1.9, 4.9), (1.6, 4.7), (0.2, 4.7), (0.2, 0)], m, 16, codes=[BLACK, BRONZE, BRONZE, BRONZE, STONE, STRIP],
              emit=[0, 0, 0, 0, 0, 0.3, 0.6], wear=[0, 0.4, 0.5, 0.5, 0.4, 0, 0], cap=(False, False))  # fmt: skip
        for k in range(6):
            slab(g, (1.6, 0.16, 4.2), m @ rotate("z", 60 * k) @ move(2.7, 0, 1.2) @ rotate("y", 90) @ rotate("z", 24), BLACK)
        for q in (-1, 1):
            duct(g, [foot.place(a + q * 7.0, b - 6, 0.8), foot.place(a + q * 7.0, b + 6, 0.8)], 0.8, 8, BARE, seen=UP)
    else:
        for q in (-4.4, 0.0, 4.4):
            for p in (-3.2, 3.2):
                level = float(rng.uniform(0.35, 0.9))
                glow(g, foot, rect(a + q - 1.5, a + q + 1.5, b + p - 1.9, b + p + 1.9), 0.06, (level * 0.6, level))
        for q in (-6.6, -2.2, 2.2, 6.6):
            bar(g, foot, a + q, b - 6.2, b + 6.2, 0.8, 0, 1.6, BLACK, ends=False)
        bar(g, foot, a, b - 0.5, b + 0.5, 16.0, 0, 2.2, BRONZE)
    wall = elevation(ROOF.place(a, b + 7.8 - x, -5.6), -ROOF.m[:3, 0])
    for q in (-5.4, 0.0, 5.4):
        level = float(rng.uniform(0.3, 0.9))
        glow(g, wall, rect(1.4, 3.8, q - 1.8, q + 1.8), 0.08, (level * 0.5, level))


def ridge(g, w, h):
    """A body of its own in the simulation, 6 m high; blockhouses, cowls and a mast stand on it."""
    face = elevation((147.4, HIGH, 0), (-1, 0, 0))
    course(g, face, 0, [(-h, 0), (h, 0)], [(-0.5, -4), (-0.5, 0.4), (0.8, 0.0), (1.4, -0.4), (1.4, -4)], BLACK, codes=[BLACK, BLACK, BRONZE, BRONZE, BLACK],
           cap=HIDDEN)  # fmt: skip
    for q in (-18.75, 18.75):
        rooms(g, face, rng, 2.9, q - 17.6, q + 17.6, 1.7, 4.4, 0.62, (0.25, 0.9), out=-0.7, deep=1.4)
        post(g, face, 1.2, 4.6, q + 18.75, 1.4, -2, -0.1, BLACK)
    course(g, face, 0, [(-h, 0), (h, 0)], [(4.2, -6), (4.2, -0.6), (4.6, -0.2), (5.4, -0.4), (6.0, -1.6), (6.0, -6)], BLACK,
           codes=[STONE, BRONZE, BRONZE, BLACK, BLACK], cap=HIDDEN)  # fmt: skip
    top = w.moved(out=5.4)
    for i, (a0, a1) in enumerate(((-h, -11.6), (-11.4, 3.6), (3.8, 24.6), (24.8, h))):
        cladding(g, top, rect(a0 + 0.1, a1 - 0.1, 150.6, 171.2), 0.6, BLACK, base=-2, soft=0.3, layer=1.5 if i % 2 else 0.0, shade=tone(rng))
    slope = Face([(171.2, HIGH + 6, -h), (171.2, HIGH + 6, h), (177.2, HIGH - 0.5, h), (177.2, HIGH - 0.5, -h)], (1, 1, 0), (0, 0, 1))
    for q in (-28.1, -9.4, 9.4, 28.1):
        cladding(g, slope, rect(q - 9.2, q + 9.2, -4.3, 4.3), 0.4, BLACK, base=-1, soft=0.3, shade=tone(rng))
    for a in (-22.0, 14.0):  # blockhouses
        c = w.place(a, 161.5, 0)
        plan = octagon(9.2, 9.4, 2.4, c[0], c[2])
        house = tower([(HIGH + 5.8, plan), (HIGH + 8.4, plan)])
        house.core(g, 0, BLACK, ends=(False, True), crisp=True)
        roof = tower([(HIGH + 8.4, octagon(9.8, 10.0, 2.6, c[0], c[2])), (HIGH + 9.0, octagon(9.8, 10.0, 2.6, c[0], c[2])),
                      (HIGH + 9.9, octagon(7.4, 7.6, 2.0, c[0], c[2]))])  # fmt: skip
        roof.core(g, 0, BLACK, crisp=True)
        for d, half in (((-1, 0, 0), 9.2), ((0, 0, -1), 9.4), ((0, 0, 1), 9.4)):
            wall = elevation(vec(c[0], HIGH, c[2]) + vec(*d) * half, d)
            for q in (-4.4, 0.0, 4.4):
                level = float(rng.uniform(0.3, 1.0))
                glow(g, wall, rect(6.7, 8.0, q - 1.7, q + 1.7), 0.06, (level * 0.5, level))
                bar(g, wall, 8.1, q - 1.9, q + 1.9, 0.3, 0, 0.7, BLACK, ends=False)
        finekit.dress(g, elevation((c[0], HIGH + 9.9, c[2]), UP, (0, 0, 1)), 0, 0, 8.0, 8.0, 1.4, 0.0, codes=(BLACK, BRONZE), kinds=("terrace",), turn=0)
    # Cowl of a vent
    lathe(g, [(5.8, 3.4), (7.2, 3.0), (9.0, 3.0), (9.2, 4.1), (9.8, 4.3), (10.6, 3.3), (11.0, 0)], upright(w.m, -3.0, 161.5), 12,
          codes=[BRONZE, BLACK, STONE, BRONZE, BLACK, BLACK], wear=[0.5, 0.3, 0.2, 0.5, 0.6, 0.4, 0], cap=(False, False))  # fmt: skip
    # The mast: a lattice with its lamp at two thirds, and cross arms
    foot = w.place(34, 160, 5.6)
    lattice(g, foot, foot + UP * 23, 2.0, 0.45, 4, 0.26, BARE)
    rod(g, foot + UP * 22, foot + UP * 30.4, 0.2, BARE, 4, end=0.05)
    lathe(g, [(0, 2.9), (0.8, 2.7), (1.0, 2.2)], look(foot, UP, (0, 0, 1)), 8, BLACK, wear=[0.4, 0.5, 0.5])
    lamp = look(foot + UP * 15.0, UP, (0, 0, 1))
    lathe(g, [(-0.5, 1.2), (-0.3, 1.3), (-0.2, 0.9)], lamp, 8, BRONZE, wear=[0.5] * 3)
    lathe(g, [(-0.2, 0.9), (0.4, 0.8), (0.9, 0)], lamp, 8, SIGNAL, emit=[1, 1, 1], cap=(False, False))
    for y, half in ((19.5, 3.4), (23.5, 2.2)):
        rod(g, foot + UP * y - vec(0, 0, half), foot + UP * y + vec(0, 0, half), 0.12, BARE, 4)
        rod(g, foot + UP * y - vec(half, 0, 0), foot + UP * y + vec(half, 0, 0), 0.12, BARE, 4)


KEEL = elevation((0, DEEP, 0), DOWN, (0, 0, 1))


def bottom():
    """The keel from below: slabs in two layers between long girders, a spine of glowing vents, mains."""
    g = model.part("bottom")
    w, h = KEEL, LONG
    plate(g, w, rect(-h, h, -OUT + 15, OUT - 15), [(0, -8, 0), (0, -6.5, 0)], MACHINERY, tone=0.35)
    for s in (1, -1):
        for x0, x1 in ((27, 62), (70, 106), (114, 170)):
            for i, (z0, z1) in enumerate(((-h, -26), (-25.6, 25.6), (26, h))):
                b0, b1 = sorted((s * x0, s * x1))
                cladding(g, w, rect(z0 + 0.2, z1 - 0.2, b0, b1), float(rng.uniform(0.2, 0.9)), BLACK, base=-3, soft=0.4, layer=2.4 if (i + x0) % 2 else 0.0,
                         shade=tone(rng))  # fmt: skip
        for x in (24.5, 66.0, 110.0):  # girders
            course(g, w, 0, [(s * x - 1.6, 0), (s * x + 1.6, 0)], [(-h, -3), (-h, 1.8), (h, 1.8), (h, -3)], BLACK, cap=BLACK, broad=1)
            for a in np.arange(-h + 12.5, h, 25.0):
                bar(g, w, a, s * x - 2.4, s * x + 2.4, 2.4, -1, 2.3, BRONZE, ends=False)
        for x, r in ((63.6, 0.9), (68.6, 0.7), (107.4, 0.9)):
            duct(g, [w.place(-h, s * x, 0.4), w.place(h, s * x, 0.4)], r, 6, BARE if r < 0.8 else BLACK, collars=3, collar=BRONZE, seen=DOWN)
        for a in (-50.0, 0.0, 50.0):
            rooms(g, w, rng, a, *sorted((s * 80, s * 97)), 3.6, 3.4, 0.6, (0.2, 0.7), out=1.0, deep=2.0)
    for a in (-50, 0, 50):
        x = recess(g, w, rect(a - 21, a + 21, -21, 21), ((2.0, 1.4), (1.2, 1.2)), 5.0, BLACK, BRONZE, RUBBER, proud=2.4, edge=0.4)
        for q in (-12.4, -4.1, 4.1, 12.4):
            bar(g, w, a + q, -21 + x, 21 - x, 2.6, -5, 0.8, BLACK, ends=False)
        for q in (-8.2, 0.0, 8.2):
            glow(g, w, rect(a + q - 1.2, a + q + 1.2, -16, 16), -4.8, 0.55, STRIP)
        for b in (-9.0, 9.0):
            post(g, w, a - 21 + x, a + 21 - x, b, 1.6, -5, 1.6, BLACK, ends=False)
    HOME["bottom"] = move(0, 0, -375)
    for i in range(1, 6):
        model.copy(f"bottom_{i + 1}", "bottom", move(0, 0, 150 * i))


def bridge():
    """Crosses the trench between two reactors: from here one sees how far there is to go. A girder with
    a lit gallery behind its struts."""
    g = model.part("bridge")
    half = WALL + 1.5
    for turn in (0, 180):  # both sides are the same
        n = rotate("y", turn)
        w = elevation(n[:3, :3] @ vec(0, 0, -14), n[:3, :3] @ vec(0, 0, -1))
        ends = [(-half, 0), (half, 0)]
        course(g, w, 0, ends, [(84, -4.5), (84, -3.4), (84.6, -2.6), (87.0, -0.4), (87.8, 0.0), (88.8, 0.0), (89.2, -0.5), (89.2, -4.5)], BLACK,
               codes=[BLACK, BRONZE, BLACK, BRONZE, BRONZE, BRONZE, STONE], cap=HIDDEN, broad=2.0)  # fmt: skip
        course(g, w, 0, ends, [(95.0, -4.5), (95.0, -0.5), (95.4, 0.0), (96.4, 0.0), (96.8, -0.4), (99.0, -0.6), (99.4, -0.2), (100.2, -0.2), (100.6, -0.8),
                               (100.6, -4.5)], BLACK,
               codes=[STONE, BRONZE, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BRONZE, BLACK], cap=HIDDEN, broad=2.0)  # fmt: skip
        lining(g, [w.place(a, b, -3.6) for a, b in ((88.8, -half), (88.8, half), (95.4, half), (95.4, -half))], w.m[:3, 1], STONE, (16, 1))
        count, step = 12, 2 * half / 12
        for k in range(count):
            b = -half + step * k
            lit = k not in (2, 9)
            for i in range(3):
                q = b + step * (i + 0.5) / 3
                if lit:
                    level = float(rng.uniform(0.45, 1.0))
                    glow(g, w, rect(90.2, 94.0, q - 1.4, q + 1.4), -3.5, (level * 0.5, level), LAMP if (k + i) % 4 else STRIP)
                post(g, w, 89, 95.2, b + step * i / 3, 0.45, -3.6, -2.8, BLACK, ends=False)
            up = k % 2 == 0
            rod(g, w.place(89.0 if up else 95.2, b, -0.7), w.place(95.2 if up else 89.0, b + step, -0.7), 0.42, BLACK, 4)
            if k % 2 == 0:
                pier(g, w, cut_plan(b, 1.3 if k % 4 else 1.9, -0.1, 0.4, 4), [(86.6, 0.3), (88.2, 0.3), (88.8, 0), (95.4, 0), (96.0, 0.3), (99.2, 0.3)],
                     codes=[BRONZE, BRONZE, BLACK, BRONZE, BRONZE if k % 4 else BLACK])  # fmt: skip
            else:
                rod(g, w.place(89, b, -0.7), w.place(95.3, b, -0.7), 0.35, BLACK, 4)
    top = ROOF
    for i, b in enumerate(np.linspace(-half, half, 7)[:-1]):
        b1 = b + 2 * half / 6
        cladding(g, top, rect(-10.8, 10.8, b + 0.15, b1 - 0.15), 0.1, BLACK, base=-2, soft=0.2, layer=2.0 if i % 2 else 0.0, rise=0.25, shade=tone(rng))
    for a in (-7.0, 7.0):
        duct(g, [top.place(a, -half, 0.4), top.place(a, half, 0.4)], 0.6, 8, BARE if a > 0 else BRONZE, collars=5, seen=UP)
    # From below: ribs, lamps in deep boxes, mains
    low = elevation((0, 84, 0), DOWN, (0, 0, 1))
    plate(g, low, rect(-11, 11, -half, half), [(0, -3.5, 0), (0, -3, 0)], MACHINERY, tone=0.35)
    for b in np.linspace(-55, 55, 11):
        course(g, low, 0, [(b - 0.9, 0), (b + 0.9, 0)], [(-11, -3), (-10.4, -0.4), (-8, 0.0), (8, 0.0), (10.4, -0.4), (11, -3)], BLACK,
               codes=[STONE, BLACK, BRONZE, BLACK, STONE], cap=STONE, broad=20)  # fmt: skip
    for b in (-33.0, 0.0, 33.0):
        recess(g, low, rect(-7.0, 7.0, b - 2.6, b + 2.6), ((0.9, 0.7),), 1.4, BLACK, BRONZE, STRIP, emit=0.9, out=-0.5, proud=0.7, edge=0.2)
    for a in (-8.8, 8.8):
        duct(g, [low.place(a, -half, -1.4), low.place(a, half, -1.4)], 1.0, 8, BARE, collars=6, seen=DOWN)
    for s in (1, -1):  # brackets into the walls, open in the middle
        for z in (-9, 9):
            at = move(0, 0, z)
            outer = [(s * (WALL + 1), 58), (s * (WALL - 1.2), 62), (s * (WALL - 3.4), 70.5), (s * (WALL - 7.6), 78.4), (s * (WALL - 14), 84.6)]
            inner = [(s * (WALL + 1), 66), (s * (WALL + 0.4), 70), (s * (WALL - 1.2), 75), (s * (WALL - 4.6), 80.6), (s * (WALL - 8.4), 84.6)]
            rings = [[(x, y, d) for x, y in outer] + [(x, y, d) for x, y in inner[::-1]] for d in (-1.5, 1.5)]
            arm = Body(rings, at)
            arm.core(g, 0, BLACK, crisp=True)
            for p, q in zip(outer, outer[1:]):
                edge_bar(g, vec(*p, z), vec(*q, z), vec(-s, -0.6, 0), 1.0, 0.35)
            for t in (0.3, 0.62):
                rod(g, (s * (WALL + 0.5), 66 + 18.6 * t, z), (s * (WALL - 8.4 * t * 0.9), 84.6 if t > 0.5 else 80, z), 0.4, BARE, 4)
    HOME["bridge"] = move(0, 0, BRIDGES[0])
    model.copy("bridge_2", "bridge", move(0, 0, BRIDGES[1] - BRIDGES[0]))


def edge_bar(g, p, q, normal, wide, high):
    """Strap of bronze along the outer edge of something flat."""
    slab(g, (wide * 2.4, high * 2, float(np.linalg.norm(q - p)) + 0.1), look((p + q) / 2, q - p, normal), BRONZE, 0.6)


# --- reactors -------------------------------------------------------------------------------

SUN = vec(0, 22, 0)


class Ball(Surface):
    """Sphere around a sun. a turns around the x axis from above towards -z, b runs from its left pole (0)
    to the right one (180), both in degrees."""

    eps = (0.05, 0.05)

    def __init__(self, radius):
        self.radius = radius

    def points(self, a, b):
        t, s = np.radians(a), np.radians(b)
        return SUN + np.stack([-np.cos(s), np.sin(s) * np.cos(t), -np.sin(s) * np.sin(t)], -1) * self.radius

    def at(self, a, b):
        p = self.points(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        return p, unit(p - SUN)


def patch(t0, t1, s0, s1, margin=0.0):
    return [(t0 + margin, s0 + margin), (t1 - margin, s0 + margin), (t1 - margin, s1 - margin), (t0 + margin, s1 - margin)]


def reactor():
    """A sun between two pylons, in a cradle, under a cage and between two coils. Its lids turn about the
    axis of the pylons: nothing may stand between 15.3 and 17.6 m from the middle."""
    g = model.part("reactor_1")
    m = look(SUN, (1, 0, 0), UP)
    R = 12.4
    lathe(g, [(R * math.sin(t), R * math.cos(t)) for t in np.linspace(-math.pi / 2 + 0.04, math.pi / 2 - 0.04, 15)], m, 36, HEART, emit=[1.0] * 15,
          cap=(False, False))  # fmt: skip
    inside = Ball(13.9)
    for t in (-150, -118, -62, 0, 62, 118, 150):  # the cage: thin bars, wide apart where the ship comes from
        plate(g, inside, patch(t - 1.0, t + 1.0, 24, 156), [(0, -0.35, 0), (0, 0.2, 0.4), (0.1, 0.3, 0.5)], BLACK, db=15)
    for s in (1, -1):
        lathe(g, [(8.0, 11.05), (7.65, 11.35), (8.0, 11.65), (8.5, 11.45), (8.5, 11.05), (8.0, 11.05)], m if s > 0 else m @ rotate("x", 180), 36, BRONZE,
              wear=[0.3, 0.5, 0.5, 0.4, 0.3, 0.3], cap=(False, False))  # fmt: skip
    # Cradle: the lower third of a shell, open towards the sides
    shell = Ball(18.6)
    for i, (t0, t1) in enumerate(((122, 150), (150, 180), (180, 210), (210, 238))):
        for k, (s0, s1) in enumerate(((30, 62), (62, 90), (90, 118), (118, 150))):
            bronze = (i + k) % 3 == 0
            plate(g, shell, patch(t0, t1, s0, s1, 0.5), [(0, -0.85, 0), (0, 0.1, 0.5), (0.15, 0.4, 0.6), (1.1, 0.4, 0.1), (1.2, 0.0, 0)],
                  BRONZE if bronze else BLACK, da=15, db=16, tone=tone(rng))  # fmt: skip
    for t in (120.5, 239.5):  # its rim, with the rails of the lids
        plate(g, Ball(18.2), patch(t - 2.4, t + 2.4, 27, 153), [(0, -0.4, 0), (0, 0.6, 0.5), (0.3, 0.95, 0.6)], BRONZE, db=9, tone=0.6)
    lathe(g, [(0, 15.8), (0.9, 15.4), (1.2, 14.6), (2.6, 12.9), (3.0, 13.1), (3.7, 12.6), (3.9, 11.6), (5.0, 9.4)], look((0, 1.0, 0), UP, (0, 0, 1)), 32,
          codes=[BLACK, BRONZE, BLACK, BRONZE, BRONZE, BLACK, BLACK], wear=[0.4, 0.6, 0.3, 0.4, 0.6, 0.6, 0.3, 0], cap=(False, False))  # fmt: skip
    for k in range(12):  # fins of the foot
        t = 2 * math.pi * (k + 0.5) / 12
        d, w = vec(math.cos(t), 0, math.sin(t)), vec(-math.sin(t), 0, math.cos(t))
        fin = Body([[d * r + UP * y + w * h for r, y in ((16.2, 1.0), (16.2, 2.0), (13.2, 5.6), (11.0, 6.6), (9.5, 1.0))] for h in (-0.6, 0.6)])
        fin.core(g, 0, BRONZE if k % 3 == 0 else BLACK, 0.6, crisp=True)
    for s in (1, -1):
        pylon(g, s)
        # Coil that holds the plasma: a ring around the axis, in clasps
        coil = m if s > 0 else m @ rotate("x", 180)
        lathe(g, [(14.7, 10.3), (14.5, 11.0), (14.7, 11.9), (15.4, 12.1), (16.1, 11.9), (16.3, 11.0), (16.1, 10.3), (15.4, 10.1), (14.7, 10.3)], coil, 32,
              codes=[BRONZE] * 7 + [STONE], wear=[0.2] * 9, cap=(False, False), tone=0.7)  # fmt: skip
        for k in range(12):
            t = 2 * math.pi * k / 12 + 0.26
            c, n = math.cos(t), math.sin(t)
            slab(g, (2.5, 1.3 if k % 3 else 2.4, 2.4), coil @ matrix(vec(c * 11.05, n * 11.05, 15.4), vec(c, n, 0), vec(-n, c, 0), vec(0, 0, 1)), BLACK)
    model.pivot("reactor_1", SUN)
    # Lids: two shells that turn about the axis of the pylons and slide into the cradle
    for name, way, r in (("cage_1_a", 1, 16.9), ("cage_1_b", -1, 15.9)):
        lid = model.part(name)
        ball = Ball(r)
        turns = (2, 40, 78, 117)
        for i, (t0, t1) in enumerate(zip(turns, turns[1:])):
            for k, (s0, s1) in enumerate(((30, 58), (58, 90), (90, 122), (122, 150))):
                a0, a1 = sorted((way * (t0 + 1.8), way * (t1 - 1.8)))
                code = BRONZE if (i + k) % 4 == 1 else BLACK
                rings = [(0, -0.5, 0), (0, 0.05, 0.5), (0.2, 0.28, 0.6), (1.0, 0.28, 0.2), (1.12, -0.12, 0), (1.5, -0.12, 0), (1.7, 0.2, 0.4)]
                plate(lid, ball, [(a0, s0 + 1.8), (a1, s0 + 1.8), (a1, s1 - 1.8), (a0, s1 - 1.8)], rings, code, codes=[code, code, code, code, RUBBER, BLACK],
                      fill_code=BLACK, da=13, db=15, tone=tone(rng))  # fmt: skip
                mid, half = (a0 + a1) / 2, 8.6
                if 0 < k < 3:  # a grille of thin lines: two broad ones over the bright seam would be a face
                    for q in (-8.0, -2.7, 2.7, 8.0):
                        c = (s0 + s1) / 2 + q
                        plate(lid, ball, [(mid - half, c - 1.25), (mid + half, c - 1.25), (mid + half, c + 1.25), (mid - half, c + 1.25)],
                              [(0, 0.1, 0), (0, 0.32, 0.5), (0.1, 0.4, 0.6), (0.2, 0.26, 0)], BRONZE, fill_code=STRIP, emit=0.42, da=9)  # fmt: skip
                else:
                    for q in (-5.5, 0, 5.5):
                        plate(lid, ball, patch(mid + q - 1.0, mid + q + 1.0, s0 + 8, s1 - 8), [(0, 0.1, 0), (0, 0.42, 0.5)], BRONZE)
        for s in (30, 58, 90, 122, 150):
            plate(lid, ball, patch(*sorted((0.0, way * 118)), s - 1.7, s + 1.7), [(0, -0.5, 0), (0, 0.32, 0.5), (0.18, 0.46, 0.6)], BRONZE, da=11, tone=0.6)
            for t in (40, 78):  # knots where the ribs cross
                plate(lid, ball, patch(way * t - 2.6, way * t + 2.6, s - 2.5, s + 2.5), [(0, 0.2, 0), (0, 0.42, 0.5), (0.15, 0.5, 0.6)], BLACK, tone=0.6)
        for t in (1.0, 40, 78, 117.0):
            plate(lid, ball, patch(way * t - 1.6, way * t + 1.6, 29, 151), [(0, -0.5, 0), (0, 0.3, 0.5), (0.18, 0.44, 0.6)], BRONZE, db=10, tone=0.6)
        model.pivot(name, SUN)
        counted(lid, name)
    counted(g, "reactor_1")
    for name in ("reactor_1", "cage_1_a", "cage_1_b"):
        HOME[name] = move(0, 0, REACTORS[0])
        for i in (1, 2):
            model.copy(name.replace("_1", f"_{i + 1}", 1), name, move(0, 0, REACTORS[i] - REACTORS[0]))


def pylon(g, s):
    """Horn that embraces the ball and carries the bearing of the lids, with fins that cool it."""
    stations = Curve([1.5, 9, 17, 27, 35, 41.0, 44.0], np.array([(7.8, 8.0, 6.0), (12.2, 7.2, 5.0), (16.6, 6.4, 3.6), (16.6, 6.0, 3.6), (12.6, 4.6, 4.0),
                                                                 (6.6, 2.8, 3.4), (1.8, 0.5, 0.8)]))  # fmt: skip
    ys = (1.5, 5, 9, 13, 17, 22, 27, 31, 35, 38.2, 41, 44)
    rings = []
    for y in ys:
        x, w, t = stations(np.array([y]))[0]
        rings.append([(s * px, y, pz) for px, pz in ((x, w), (x + t * 0.5, w), (x + t, w * 0.55), (x + t, -w * 0.55), (x + t * 0.5, -w), (x, -w))])
    body = Body(rings)
    body.core(g, 0, BLACK, crisp=True)
    for i in range(len(ys) - 1):
        face = body.face(i, 2, UP)
        size = np.ptp(np.array(face.outline), 0)
        if i < 10:
            cladding(g, face, face.shrunk(0.35), 0.3, BRONZE if i in (0, 1, 8, 9) else BLACK, soft=0.16, shade=tone(rng, 0.6))
        for k in (2, 3):
            body.band(g, [("up", i, k)], 0.45, 0.2, rng=rng)
        if 2 <= i <= 7 and i not in (4, 5):
            slit(g, face, 0, 0, size[0] - 1.3, 0.9, high=0.25, frame=0.35, over=0.3)
        if 2 <= i <= 6:  # cooling fins on both flanks
            for k in (1, 4):
                side = body.face(i, k, UP)
                wide = float(np.ptp(np.array(side.outline), 0)[1])
                for q in np.linspace(-0.38, 0.38, 4):
                    slab(g, (wide * 0.7, 0.9, 0.3), side.spot(size[0] * q, 0, 0.25), BRONZE if i % 2 else BLACK)
    # Bearing: its inner side carries the lids, its cap looks into the trench
    lathe(g, [(-1.6, 5.6), (-1.2, 6.4), (0.6, 6.4), (1.2, 5.8), (1.2, 4.2), (0.4, 3.8), (0.4, 0)], look((s * 15.6, 22, 0), (-s, 0, 0), UP), 20,
          codes=[BLACK, BRONZE, BRONZE, BLACK, BLACK, STRIP], wear=[0.4, 0.6, 0.6, 0.6, 0.4, 0, 0], emit=[0, 0, 0, 0, 0, 0.4, 0.9], cap=(False, False))  # fmt: skip
    axle = look((s * 15.2, 22, 0), (s, 0, 0), UP)
    lathe(g, [(4.0, 5.4), (4.8, 5.4), (5.1, 5.0), (5.5, 5.0), (5.8, 4.4), (5.8, 3.4), (6.2, 3.1), (6.2, 2.3), (5.6, 2.0), (5.6, 0)], axle, 20,
          codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK, BLACK, BRONZE, BRONZE, LAMP], wear=[0, 0.5, 0.6, 0.4, 0.6, 0.3, 0.4, 0.6, 0, 0],
          emit=[0] * 8 + [0.4, 0.8], cap=(False, False))  # fmt: skip
    studs(g, axle @ move(0, 0, 5.8), 3.9, 6, 0.3, 0.25)
    for z in (-1, 1):  # feeds from the floor to the bearing
        cable(g, (s * 18.4, 1.5, z * 10.4), (s * 19.8, 17.6, z * 3.6), -2.2, 0.5, BARE, steps=5, down=(0, -0.3, -z * 0.6))


# --- the great cannon -----------------------------------------------------------------------

CANNON = vec(-125, 150, -250)


def cannon():
    keep_of_the_cannon()
    cannon_mount()
    cannon_gun()
    for name in ("hull", "cannon_mount", "cannon", "cannon_iris"):
        counted(model.parts[name], name)
    model.point("muzzle_cannon", CANNON + (0, 0, 22), (0, 0, 1), 12)
    model.point("light_cannon", CANNON + (0, 0, 26), (0, 0, 1), 200)
    model.point("smoke_cannon", CANNON + (0, 14, 0), UP, 6)


def keep_of_the_cannon():
    """The tower under the cannon: eight sides on a stepped foot, buttresses, a fighting deck and the ring on
    which the mount turns."""
    g = model.part("hull")
    x0, z0 = CANNON[0], CANNON[2]
    foot = move(x0, 0, z0)
    base = tower([(99.0, octagon(25, 25, 8)), (102.6, octagon(25, 25, 8)), (103.4, octagon(24.2, 24.2, 7.7)), (104.2, octagon(22.4, 22.4, 7.2)),
                  (106, octagon(20.4, 20.4, 6.6))], foot)  # fmt: skip
    base.core(g, 0, BLACK, crisp=True)
    core = tower([(105, octagon(17.6, 17.6, 5.8)), (126, octagon(14.4, 14.4, 4.8))], foot)
    core.core(g, 0, MACHINERY, crisp=True)
    keep = tower([(106, octagon(20, 20, 6.5)), (122, octagon(17.0, 17.0, 5.6))], foot)
    for k in range(8):
        low = base.face(0, k, UP)
        width = float(np.ptp([p[1] for p in low.outline]))
        cladding(g, low, rect(-1.3, 1.3, -width / 2 + 0.6, width / 2 - 0.6), 0.4, BRONZE if k % 2 else BLACK, soft=0.2, layer=0.6 if k % 2 else 0.0,
                 second=BLACK, shade=tone(rng))  # fmt: skip
        wall = keep.face(0, k, UP)
        wide = k % 2
        a = np.ptp([p[0] for p in wall.outline]) / 2
        b_low, b_top = (max(abs(p[1]) for p in wall.outline if (p[0] < 0) == (s < 0)) for s in (-1, 1))
        if wide:
            step = b_top * 2 / 3
            for i in range(3):
                b = step * (i - 1)
                hole = ogive(4.6, 12.6, None, 4, -a + 1.4, b)
                pierced(g, wall, -a, a, b - step / 2, b + step / 2, hole, 0.0, shade=tone(rng, 0.5, 0.12))
                lancet(g, wall, -a + 1.4, b, 4.6, 12.6, rng, 2, 3.6, ((0.7, 0.6),), 0.9, emit=(0.65, 1.0), bars=0.35, steps=4, proud=0.35)
            for s in (1, -1):
                shape = [(-a, s * (b_top - 0.02)), (a, s * (b_top - 0.02)), (-a, s * b_low)]
                cladding(g, wall, shape, 0.0, BLACK, soft=0.1)
                pier(g, wall, cut_plan(s * step / 2, 0.8, 0.7, 0.4, 1), [(-a, 0.3), (-a + 1.4, 0.3), (-a + 1.8, 0), (a - 1.6, 0), (a - 0.8, 0.35), (a, 0.35)],
                     codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK])  # fmt: skip
        else:
            cladding(g, wall, wall.shrunk(0.1), 0.0, BLACK, base=-2)
            rooms(g, wall, rng, 2.4, -2.0, 2.0, 2.4, 2.0, 1.0, (0.5, 1.0), out=0.25, deep=0.2)
            rooms(g, wall, rng, -1.8, -2.4, 2.4, 2.4, 2.4, 1.0, (0.5, 1.0), out=0.25, deep=0.2)
        d = wall.normal * vec(1, 0, 1)
        up = elevation(vec(x0, 0, z0) + unit(d) * (17.0 if wide else 16.1), d)
        half = 11.4 if wide else 4.0
        corbels(g, up, 126.2, -half + 1.2, half - 1.2, 3.8 if wide else 2.8, 1.9, 3.8, 0.9, BLACK, out=-0.3, trim=BRONZE, lights=0.8, rng=rng)
        course(g, up, 0, [(-half - 0.8, 0), (half + 0.8, 0)], [(121.8, -3), (121.8, 0.0), (122.4, 0.0), (122.4, -3)], BRONZE, cap=HIDDEN)
    path = [(p[0], p[2]) for p in tower([(0, octagon(18.4, 18.4, 6)), (1, octagon(18.4, 18.4, 6))]).rings[0]]
    around = [(-1.0, -4), (-1.0, -0.2), (-0.4, 0.4), (0.5, 0.4), (0.8, 0.0), (3.0, 0.0), (3.2, 0.4), (3.9, 0.4), (4.2, 0.0), (4.2, -4)]
    ring_course(g, x0, z0, path, [(127.0 + up, out) for up, out in around], [STONE, BRONZE, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BRONZE, BLACK])
    for k in range(8):
        p, q = vec(*path[k]), vec(*path[(k + 1) % 8])
        mid, long = (p + q) / 2, float(np.linalg.norm(q - p))
        out = unit(vec(mid[0], 0, mid[1]))
        up = elevation(vec(x0 + mid[0], 0, z0 + mid[1]), out)
        battlement(g, up, 131.1, -long / 2 + 0.3, long / 2 - 0.3, 3.4, 1.5, -1.2, 0.0, trim=BRONZE)
        cladding(g, up, rect(128.1, 129.8, -long / 2 + 1.4, long / 2 - 1.4), 0.25, BLACK, out=-0.05, soft=0.15, shade=tone(rng))
    ring = look((x0, 0, z0), UP, (0, 0, 1))
    lathe(g, [(130.4, 18.0), (130.4, 16.9), (131.2, 16.6), (132.2, 16.6), (132.6, 16.0), (132.8, 15.2), (132.8, 0)], ring, 40,
          codes=[MACHINERY, BRONZE, BLACK, BRONZE, BRONZE, MACHINERY], wear=[0, 0.3, 0.6, 0.5, 0.6, 0.4, 0], cap=(False, False))  # fmt: skip
    for k in range(36):  # teeth of the slewing ring
        slab(g, (0.9, 0.9, 1.1), ring @ rotate("z", 10 * k) @ move(16.9, 0, 131.7) @ rotate("x", 90), BARE)
    for k in range(4):  # buttresses at the corners, open below
        t = math.radians(45 + 90 * k)
        d, w = vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t))
        c = foot[:3, 3]
        outer = [(33.0, 99.5), (33.0, 104.5), (31.6, 106.2), (27.6, 111.5), (23.4, 117.6), (20.0, 122.0)]
        inner = [(27.5, 99.5), (27.2, 103.0), (25.6, 106.5), (22.6, 109.5), (18.5, 111.0), (15.0, 113.0)]
        wing = Body([[c + d * r + w * (s * h) + UP * y for r, y in (*outer, *inner[::-1])] for s, h in ((-1, 1.7), (1, 1.7))])
        wing.core(g, 0, BLACK, crisp=True)
        for (r0, y0), (r1, y1) in zip(outer[1:], outer[2:]):
            edge_bar(g, c + d * r0 + UP * y0, c + d * r1 + UP * y1, unit(d * (y0 - y1) * -1 + UP * abs(r1 - r0)), 1.7, 0.3)
        lathe(g, [(103.5, 2.3), (105.6, 2.3), (106.0, 2.7), (106.6, 2.7), (107.0, 1.9), (112.4, 0.3), (112.7, 0.6), (113.1, 0.6), (113.4, 0.15),
                  (115.4, 0.03)], look(c + d * 31.4, UP, (0, 0, 1)), 8,
              codes=[BLACK, BRONZE, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BRONZE, BARE], wear=[0, 0.4, 0.6, 0.6, 0.4, 0.4, 0.6, 0.6, 0.4, 0.3],
              cap=(False, False), start=22.5)  # fmt: skip
        front = elevation(c + d * 33.0, d)
        slit(g, front, 101.6, 0, 3.6, 1.0, high=0.2, frame=0.4, emit=0.9)
    model.pivot("hull", (0, 0, 0))


def ring_course(g, x0, z0, path, section, codes):
    """Moulding round a tower: `path` are its (x, z) corners seen from above, `section` lists (y, out)."""
    line = [(-x, z) for x, z in path]  # b of this wall runs against x
    turn = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(line, [*line[1:], line[0]]))
    course(g, elevation((x0, 0, z0), (0, 0, 1)), 0, line if turn < 0 else line[::-1], section, BLACK, codes, closed=True, broad=3)


def cannon_mount():
    """Turns about the upright axis and holds the ball between two arms."""
    g = model.part("cannon_mount")
    at = move(*CANNON)
    up = at @ look((0, 0, 0), UP, (0, 0, 1))
    lathe(g, [(-17.0, 14.6), (-16.6, 15.4), (-15.8, 15.6), (-15.4, 15.0), (-15.0, 15.0), (-14.6, 15.5), (-14.2, 15.2), (-13.6, 13.8), (-13.4, 11.0),
              (-13.2, 9), (-13.6, 0)], up, 40,
          codes=[BLACK, BRONZE, BLACK, RUBBER, BLACK, BRONZE, BLACK, BLACK, BRONZE, MACHINERY], wear=[0.3, 0.5, 0.6, 0.2, 0.2, 0.6, 0.6, 0.4, 0.4, 0.4, 0],
          cap=(True, False))  # fmt: skip
    studs(g, up @ move(0, 0, -13.55), 12.6, 20, 0.3, 0.3)
    stations = Curve([-16, -11.5, -5, 4, 13, 21], np.array([(11.5, 3.0, 8.5), (16.0, 2.6, 8.8), (18.2, 2.3, 7.5), (18.4, 2.1, 5.6), (16.8, 1.4, 3.4),
                                                            (13.6, 0.3, 0.6)]))  # fmt: skip
    ys = (-16, -13.5, -11, -8, -5, -1, 3.5, 7.5, 11, 14.5, 18, 21)
    for s in (1, -1):
        rings = []
        for y in ys:
            x, t, w = stations(np.array([y]))[0]
            rings.append([(s * px, y, pz) for px, pz in ((x - t, w), (x + t * 0.3, w), (x + t, w * 0.62), (x + t, -w * 0.62), (x + t * 0.3, -w),
                                                         (x - t, -w))])  # fmt: skip
        arm = Body(rings, at)
        arm.core(g, 0, BLACK, crisp=True)
        for i in range(len(ys) - 1):
            face = arm.face(i, 2, UP)
            if i < 10:
                cladding(g, face, face.shrunk(0.3), 0.28, BRONZE if i in (0, 5, 9) else BLACK, soft=0.15, shade=tone(rng, 0.55))
            for k in (2, 3):
                arm.band(g, [("up", i, k)], 0.42, 0.2, rng=rng)
            inner = arm.face(i, 5, UP)
            cladding(g, inner, inner.shrunk(0.4), 0.12, BLACK if i % 3 else BRONZE, soft=0.1, shade=tone(rng))
            if i in ((7, 8) if s > 0 else (2, 3, 7, 8)):
                slit(g, face, 0, 0, float(np.ptp(np.array(face.outline), 0)[0]) - 1.0, 0.7, high=0.2, frame=0.3, over=0.28, emit=0.8)
            if 1 <= i <= 6:
                for k in (1, 4):
                    side = arm.face(i, k, UP)
                    size = np.ptp(np.array(side.outline), 0)
                    for q in (-0.25, 0.25):
                        slab(g, (size[1] * 0.75, 0.7, 0.3), side.spot(size[0] * q, 0, 0.25), BARE if i % 2 else BRONZE)
        axle = at @ look((s * 19.2, 0, 0), (s, 0, 0), UP)
        lathe(g, [(0, 5.4), (0.8, 5.4), (1.1, 5.1), (1.6, 5.1), (2.0, 4.6), (2.0, 3.7), (1.5, 3.4), (1.5, 2.5), (2.2, 2.3), (2.6, 1.9), (2.6, 0)], axle, 28,
              codes=[BLACK, BRONZE, BLACK, BRONZE, BLACK, BLACK, STRIP, BRONZE, BRONZE, BRONZE],
              wear=[0, 0.5, 0.6, 0.4, 0.6, 0.4, 0, 0, 0.5, 0.6, 0], emit=[0, 0, 0, 0, 0, 0, 0.8, 0.8, 0, 0, 0], cap=(False, False))  # fmt: skip
        studs(g, axle @ move(0, 0, 2.0), 4.15, 10, 0.24, 0.22)
        # Bearing on the inner side: one sees it when the gun is gone
        lathe(g, [(0, 5.8), (0.4, 5.8), (0.6, 5.4), (0.6, 3.6), (0.2, 3.3), (0.2, 0)], at @ look((s * 16.1, 0, 0), (-s, 0, 0), UP), 24,
              codes=[BRONZE, BRONZE, BLACK, BRONZE, HOT], wear=[0, 0.6, 0.6, 0.6, 0.3, 0], cap=(False, False))  # fmt: skip
        # Hydraulic legs between the arm and the turntable, and the hoses of the gun
        for z in (-1, 1):
            p, q = CANNON + (s * 14.2, -13.2, z * 11.8), CANNON + (s * 18.6, -2.4, z * 6.6)
            rod(g, p, p + (q - p) * 0.62, 0.85, BLACK, 12)
            rod(g, p + (q - p) * 0.58, q, 0.45, BARE, 10)
            lathe(g, [(-0.3, 1.05), (0.3, 1.05)], look(p + (q - p) * 0.6, q - p), 12, BRONZE, wear=[0.6, 0.6])
            cable(g, CANNON + (s * 11.4, -13.4, z * 7.6), CANNON + (s * 15.4, -4.0, z * 7.4), 1.2, 0.32, RUBBER, steps=6, clamps=1, down=(-s * 0.3, 0, z))
    # Cab of the gunner on the right arm
    cab = Body([[(20.6 + x, y, z) for x, z in ((-2.2, -3.4), (1.0, -2.6), (1.0, 2.6), (-2.2, 3.4))] for y in (-9.6, -9.0, -5.9, -5.2)], at)
    cab.core(g, 0, BLACK, crisp=True)
    glass = cab.face(1, 1, UP)
    glow(g, glass, rect(-0.7, 1.1, -2.2, 2.2), 0.06, (0.5, 0.95))
    for q in (-0.75, 0.75):
        post(g, glass, -0.9, 1.3, q, 0.2, 0, 0.25, BRONZE, ends=False)
    model.pivot("cannon_mount", CANNON)


def cannon_gun():
    """The gun itself: an armoured ball that is all eye. Behind it the drum with the charges, above it the
    cylinders that take up its recoil."""
    g = model.part("cannon")
    axis = move(*CANNON) @ look((0, 0, 0), (0, 0, 1))
    lathe(g, [(-15.6, 3.0), (-13.4, 8.4), (-8.6, 13.2), (-2, 15.4), (5, 15.0), (9, 13.6)], axis, 28, MACHINERY, tone=0.4, cap=(True, False))
    # Armour follows the ball: a runs along the axis, b around it
    outline = Curve([-15.8, -12.4, -6.1, 1.7, 9.2], np.array([4.0, 10.5, 15.0, 16.3, 14.7]))
    skin = Tube(lambda z: outline(z), axis)
    for i, (z0, z1) in enumerate(((-15.4, -12.7), (-12.2, -6.4), (-5.8, 1.4), (2.0, 9.0))):
        n = 12
        for k in range(n):
            t0, t1 = 360 * (k + 0.03) / n, 360 * (k + 0.97) / n
            if abs(math.cos(math.radians((t0 + t1) / 2))) > 0.9 and i in (1, 2):
                continue
            bronze = k % 3 == 0 and i == 2
            rings = [(0, -0.7, 0), (0, 0.3, 0.5), (0.16, 0.6, 0.6)]
            if i and not bronze:
                rings += [(0.8, 0.6, 0.1), (0.9, 0.3, 0), (1.15, 0.3, 0), (1.3, 0.62, 0.4)]
            plate(g, skin, [(z0, t0), (z1, t0), (z1, t1), (z0, t1)], rings, BRONZE if bronze else BLACK, da=2.6 if i else None, db=10, tone=tone(rng))
            if i == 2 and k % 3 == 1:
                slit(g, Face([skin.points(np.array([z]), np.array([t]))[0] for z, t in ((z0, t0), (z1, t0), (z1, t1), (z0, t1))],
                             skin.at(np.array([-2.0]), np.array([(t0 + t1) / 2]))[1][0]), 0, 0, 4.4, 0.8, high=0.3, frame=0.4, over=0.85)  # fmt: skip
    # Barrel of the lens: rings that step inwards, white fire at the bottom
    windings(g, axis, 14.7, 8.6, 11.6, 3, 1.1, 40, BRONZE)
    lathe(g, [(11.4, 14.8), (11.6, 15.9), (12.6, 16.0), (13.0, 15.3), (13.3, 15.3), (13.6, 15.9), (15.4, 16.1), (15.6, 15.7), (16.0, 15.7), (16.2, 16.1),
              (17.4, 16.0), (18.3, 15.4), (18.6, 14.4), (18.3, 13.5), (16.8, 13.2), (16.4, 12.9), (15.0, 12.9), (14.4, 12.2), (11.5, 11.8)], axis, 40,
          codes=[BLACK, BLACK, BLACK, RUBBER, BLACK, BLACK, BLACK, RUBBER, BLACK, BRONZE, BRONZE, BRONZE, BLACK, BLACK, HOT, HOT, HOT, RUBBER],
          wear=[0, 0.5, 0.6, 0.2, 0.2, 0.5, 0.5, 0.2, 0.2, 0.5, 0.6, 0.6, 0.6, 0.5, 0.3, 0.3, 0.2, 0.4, 0], cap=(False, False))  # fmt: skip
    lathe(g, [(11.4, 12.0), (13.0, 10.5), (14.6, 7.5), (15.6, 3.8), (15.9, 0)], axis, 36, codes=[ENGINE] * 4, emit=[0.25, 0.35, 0.55, 0.85, 1.0],
          cap=(False, False))  # fmt: skip
    for k in range(12):  # emitters round the mouth
        t = math.pi * (k + 0.5) / 6
        c, s = math.cos(t), math.sin(t)
        frame = axis @ matrix(vec(c * 16.0, s * 16.0, 14.5), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1))
        slab(g, (1.5, 0.9, 1.4), frame, BRONZE)
        slab(g, (0.5, 1.3, 2.2), frame, BLACK)
    for k in range(6):  # prongs around the muzzle
        t = 2 * math.pi * (k + 0.5) / 6
        c, s = math.cos(t), math.sin(t)
        frame = axis @ matrix(vec(c * 15.4, s * 15.4, 0), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1))
        rows = [[(-w, lo, z), (-w * 0.6, hi, z), (w * 0.6, hi, z), (w, lo, z)] for z, w, lo,
                hi in ((9.6, 2.1, -0.4, 1.3), (12.0, 2.1, -0.2, 2.1), (15.0, 1.8, 0.0, 2.2), (18.4, 1.4, -0.3, 1.6), (20.6, 0.9, -0.9, 0.6),
                       (22.2, 0.3, -1.6, -1.0))]  # fmt: skip
        horn = Body(rows, frame)
        horn.core(g, 0, BLACK, crisp=True)
        for i in range(4):
            top = horn.face(i, 1)
            cladding(g, top, top.shrunk(0.22), 0.22, BRONZE if i % 2 else BLACK, soft=0.12, shade=0.6)
    # Drum with six charges behind the ball
    lathe(g, [(-14.6, 9.2), (-15.0, 9.4), (-15.8, 9.0), (-16.2, 8.0), (-16.2, 7.2)], axis, 32, codes=[BRONZE, BRONZE, BLACK, BLACK],
          wear=[0.4, 0.6, 0.6, 0.5, 0.2], cap=(False, False))  # fmt: skip
    lathe(g, [(-13.0, 2.4), (-18.0, 2.2), (-18.6, 1.6), (-18.6, 0)], axis, 16, BRONZE, wear=[0, 0.5, 0.6, 0.3], cap=(False, False))
    for k in range(6):
        t = math.pi * k / 3
        c = axis @ move(math.cos(t) * 4.9, math.sin(t) * 4.9, 0)
        lathe(g, [(-13.0, 1.95), (-16.6, 1.95), (-16.8, 2.2), (-17.2, 2.2), (-17.4, 1.7), (-17.9, 1.2), (-17.9, 0)], c, 14,
              codes=[BLACK, BRONZE, BRONZE, BRONZE, BLACK, STRIP], wear=[0, 0.3, 0.6, 0.6, 0.4, 0, 0], emit=[0, 0, 0, 0, 0, 0.5, 0.7], cap=(False, False))  # fmt: skip
    # Recoil cylinders and their hoses, clear of the arms at any pitch
    for s in (1, -1):
        c = axis @ move(s * 8.6, 14.6, 0)
        lathe(g, [(-9.0, 0), (-9.0, 1.3), (-8.4, 1.6), (-7.6, 1.6), (-7.2, 1.35), (1.6, 1.35), (2.0, 1.65), (3.0, 1.65), (3.2, 0.8), (10.6, 0.8), (10.8, 1.3),
                  (12.4, 1.3), (12.6, 0)], c, 16, codes=[BLACK, BRONZE, BRONZE, BRONZE, BLACK, BRONZE, BRONZE, BRONZE, BARE, BRONZE, BRONZE, BLACK],
              wear=[0.3, 0.5, 0.6, 0.6, 0.3, 0.3, 0.6, 0.6, 0.4, 0.2, 0.6, 0.6, 0.2], cap=(False, False))  # fmt: skip
        for z in (-5.6, 0.4):
            slab(g, (4.0, 2.6, 1.2), c @ move(-s * 0.2, -1.2, z), BLACK)
        cable(g, (c @ np.array([0, 0.6, -8.6, 1]))[:3], (axis @ np.array([s * 4.2, 7.2, -15.2, 1]))[:3], 2.0, 0.34, RUBBER, steps=7, clamps=1,
              down=(0, 0.4, -1))  # fmt: skip
    model.pivot("cannon", CANNON)

    # Iris: six blades over six windows. A twelfth of a turn opens them.
    iris = model.part("cannon_iris")
    lathe(iris, [(16.2, 3.4), (17.0, 3.1), (17.3, 2.6), (17.7, 2.4), (17.9, 1.8), (17.7, 1.2), (17.9, 0.8), (17.9, 0)], axis, 24,
          codes=[BRONZE, BRONZE, BLACK, BRONZE, BRONZE, RUBBER, BRONZE], wear=[0.5, 0.6, 0.4, 0.6, 0.6, 0.4, 0.5, 0], cap=(False, False))  # fmt: skip
    for k in range(6):
        for part, turn, z, high, code in ((iris, 60 * k, 16.4, 0.7, BLACK if k % 2 else BRONZE),
                                          (g, 60 * k + 30, 15.9, 0.3, BLACK)):  # the fixed blades fill the other six sectors  # fmt: skip
            corners = [(turn + d, r) for d, r in ((-15, 2.4), (-15.5, 8), (-15.5, 12.6), (-8, 13.0), (0, 13.2), (8, 13.0), (15.5, 12.6), (15.5, 8),
                                                  (15, 2.4))]  # fmt: skip
            face = Face([(axis @ np.array([math.cos(math.radians(q)) * r, math.sin(math.radians(q)) * r, z, 1]))[:3] for q, r in corners], (0, 0, 1), UP)
            rings = [(0, -0.5, 0), (0, high - 0.3, 0.5), (0.16, high, 0.7)]
            if part is iris:
                rings += [(0.7, high, 0.2), (0.75, high - 0.25, 0), (1.0, high - 0.25, 0), (1.05, high, 0.4)]
            plate(part, face, face.outline, rings, code, tone=tone(rng))
            if part is iris:  # rib and hinge of the blade
                c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
                rod(iris, (axis @ np.array([c * 3.0, s * 3.0, 17.2, 1]))[:3], (axis @ np.array([c * 11.4, s * 11.4, 17.1, 1]))[:3], 0.3,
                    BRONZE if k % 2 else BLACK, 4)  # fmt: skip
                lathe(iris, [(17.0, 0.9), (17.5, 0.9), (17.7, 0.6), (17.7, 0)], axis @ move(c * 11.2, s * 11.2, 0), 10, BARE, wear=[0.3, 0.6, 0.6, 0.2],
                      cap=(False, False))  # fmt: skip
    model.pivot("cannon_iris", CANNON)


def main():
    walls()
    floors()
    mouth()
    facade()
    sill()
    threshold()
    corners()
    outside()
    decks()
    bottom()
    bridge()
    reactor()
    cannon()
    for geo in model.parts.values():
        smoothed(geo)
    # Modules were built in the middle; bring the first of each kind to its place.
    for name, m in HOME.items():
        geo = model.parts[name]
        geo.v = [m[:3, :3] @ p + m[:3, 3] for p in geo.v]
        if name in model.pivots:
            model.pivots[name] = m[:3, :3] @ model.pivots[name] + m[:3, 3]
    for name, middle in MIDDLES.items():
        model.pivot(name, middle)
    for i, z in enumerate(REACTORS):
        model.point(f"light_reactor_{i + 1}", (0, 22, z), UP, 150)
        model.point(f"smoke_reactor_{i + 1}", (0, 40, z), UP, 6)
    for i, (x, z) in enumerate(((160, -378.5), (160, 121.5), (-160, -46.5), (-160, 378.5))):
        model.point(f"beacon_{i + 1}", (x, 121, z), UP, 2)
    model.point("mouth_front", (0, 50, -450), (0, 0, -1), 60)
    model.point("mouth_rear", (0, 50, 450), (0, 0, 1), 60)
    drawn = 0
    for name, geo in model.parts.items():
        n = 1 + sum(1 for source, _ in model.copies.values() if source == name)
        drawn += n * geo.triangles()
        print(f"    {name:<16}{geo.triangles():>7} x {n:<3}{n * geo.triangles():>8}")
    print(f"    drawn {drawn}, parts {len(model.parts)}, copies {len(model.copies)}")
    model.finish(ao_distance=26, ao_samples=int(os.environ.get("AO", 64)), spill=1.3)


main()
