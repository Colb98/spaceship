"""Builds the Bastion, the boss of chapter 9: a fortress of nine hundred metres with a trench through it.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_bastion.py

Origin: middle of the floor of the trench, which runs along z. Outside sheer walls with rows of
small lights, inside a canyon of ribs, pipes and lit slots that leads from reactor to reactor.
Volumes: src/gameplay/enemies/Bastion.ts. Whatever the walls hide lies in slots too narrow for a
ship, and nothing stands more than two metres out of them: one can fly along them at full speed.

The fortress is put together from modules that are drawn many times (`Model.copy`). In the trench
they are 45 m long: that grid brings all reactors and bridges to the middle of a module.
Parts that code turns: `cannon_mount`, `cannon`, `cannon_iris`, `cage_1_a` to `cage_3_b`.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citadelkit import (  # noqa: E402
    BLACK, BRONZE, Body, Face, armour, counted, decks_of_lamps, duct, edge, greebles, lamps, lump, octagon, rect, ring_of, sheet, slit, tank, tone, tower, tray,
)  # fmt: skip
from shipkit import (  # noqa: E402
    BARE, ENGINE, HEART, HIDDEN, HOT, LAMP, MACHINERY, RUBBER, SIGNAL, STRIP, Model, lathe, look, matrix, move, plate, rotate, slab, vec,
)  # fmt: skip

model = Model("boss_bastion")
rng = np.random.default_rng(900)
UP, DOWN = vec(0, 1, 0), vec(0, -1, 0)
STEP = 45.0
HALF = STEP / 2
WALL, HIGH, END, OUT, DEEP = 65.0, 100.0, 450.0, 185.0, -64.0
REACTORS = (-210.0, 60.0, 330.0)
BRIDGES = (-75.0, 195.0)


def flat(x0, x1, z0, z1, y, normal=UP):
    return Face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], normal, (0, 0, 1))


def place(z, left=False):
    """Matrix that brings a module from the middle of the right wall to z, or across the trench."""
    return move(0, 0, z) @ rotate("y", 180) if left else move(0, 0, z)


# --- walls of the trench --------------------------------------------------------------------


class Bay:
    """Module of the right wall around z = 0. Faces are given by depth behind the wall, height and z."""

    def __init__(self, name):
        self.geo = model.part(name)
        self.name = name
        self.back(9.0, 0, HIGH, -HALF, HALF)
        self.pylon()
        self.cornice()

    def at(self, deep, y, z):
        return vec(WALL + deep, y, z)

    def face(self, deep, y0, y1, z0, z1, lean=0.0):
        """Flat patch that looks into the trench. `lean` moves its upper edge back."""
        return Face([self.at(deep, y0, z0), self.at(deep, y0, z1), self.at(deep + lean, y1, z1), self.at(deep + lean, y1, z0)], (-1, 0, 0), UP)

    def back(self, deep, y0, y1, z0, z1, code=MACHINERY):
        f = self.face(deep, y0, y1, z0, z1)
        plate(self.geo, f, f.outline, [(0, -0.5, 0), (0, 0, 0)], code, tone=0.4)
        return f

    def pylon(self):
        """Rib between this module and the one before it, from the floor to the edge."""
        g, z = self.geo, -HALF
        rib = tower([(y, [(WALL + d, z + w), (WALL + d, z - w), (WALL + 10, z - w - 0.6), (WALL + 10, z + w + 0.6)]) for y, d, w in
                     ((-0.5, -1.6, 5.0), (11, -1.4, 4.7), (14, -0.2, 3.6), (66, -0.2, 3.2), (76, -1.6, 4.4), (100.4, -1.8, 4.7))])  # fmt: skip
        rib.core(g, 0, BLACK)
        front = rib.face(2, 0, UP)
        slit(g, front, 0, 0, 44, 0.8, high=0.5, frame=0.6, over=0.0)
        for i, k in ((0, 0), (4, 0)):
            f = rib.face(i, k, UP)
            size = np.max(f.outline, 0) - np.min(f.outline, 0)
            lump(g, f, 0, 0, (size[0] - 1.6, size[1] - 1.4), 0.5, BRONZE if i else BLACK, 0.25, tone(rng))
        rib.band(g, [("up", i, k) for i in (0, 4) for k in (0, 1)], 0.8, 0.35, rng=rng)
        lamps(g, rib.face(4, 0, UP), rng, [(8.5, b) for b in (-2, 0, 2)], (0.9, 0.9), 1.0, (0.6, 1), lift=0.6)

    def cornice(self):
        """Edge of the trench, with lamps under it, and the gallery at half height."""
        g = self.geo
        z0, z1 = -HALF + 4.7, HALF - 4.7
        beam = Body([[(WALL - 1.0, 100.3, z), (WALL + 9, 100.3, z), (WALL + 9, 90, z), (WALL + 3.6, 90, z), (WALL - 1.0, 95.0, z)] for z in (z0, z1)])
        beam.core(g, 0, BLACK)
        lump(g, beam.face(0, 4, (0, 0, 1)), 0, 0, (z1 - z0 - 1, 3.6), 0.4, BRONZE, 0.2, tone(rng))
        under = beam.face(0, 3, (0, 0, 1))
        lamps(g, under, rng, [(a, 0) for a in np.arange(-15, 15.1, 5)], (3.6, 1.0), 0.9, (0.35, 0.8), lift=0.15)
        slab(g, (4.6, 0.7, z1 - z0), move(WALL + 1.6, 51.6, 0), BLACK)
        for y in (53.0, 54.2):
            slab(g, (0.24, 0.24, z1 - z0), move(WALL - 0.5, y, 0), BARE)
        edge_ = self.face(-0.75, 51.2, 52.0, z0, z1)
        slit(g, edge_, 0, 0, z1 - z0 - 2, 0.36, across=True, high=0.12, frame=0.14)

    def pipes(self, runs=((3.2, 3.4, 2.3, BRONZE), (3.0, 8.4, 1.7, BLACK), (2.6, 12.2, 1.0, BARE))):
        """Mains along the foot of the wall. They run on through all modules."""
        for deep, y, r, code in runs:
            duct(self.geo, [self.at(deep, y, -HALF), self.at(deep, y, HALF)], r, 8, code, collars=2 if r > 1.5 else 0)


Z0, Z1 = -HALF + 4.7, HALF - 4.7  # room between two ribs


def bay_armour():
    """Sloped shields with loopholes: the plain wall that the others stand out from."""
    b = Bay("wall_a")
    b.pipes()
    low, high = b.face(0.2, 15, 50, Z0, Z1, 2.4), b.face(1.4, 55, 90, Z0, Z1, 1.6)
    armour(b.geo, low, rng, (12, 12), height=(0.4, 1.3), gap=0.3, bevel=0.35, base=-3.0, merge=0.3)
    armour(b.geo, high, rng, (17, 9), height=(0.3, 0.9), gap=0.3, bevel=0.3, base=-3.0, merge=0.3)
    for q in (-9, 0, 9):
        slit(b.geo, low, 1.0, q, 22, 1.1, high=0.45, frame=0.8, over=1.3, emit=0.9)
    lamps(b.geo, high, rng, [(a, q) for a in (-10, -7) for q in np.arange(-14.5, 15, 2.9)], (1.0, 1.4), 0.6, lift=1.0)
    lump(b.geo, high, 6, 0, (6, 26), 1.7, BRONZE, 0.5, 0.6)
    return b


def bay_machine():
    """Open slot with tanks standing in it, a pipe rack above."""
    b = Bay("wall_b")
    g = b.geo
    b.pipes()
    for i, z in enumerate((-12.4, -4.2, 4.0, 12.2)):
        tank(g, look(b.at(4.9, 32.5, z), UP, (0, 0, 1)), 17.0, 3.75, 8, 2, BLACK if i != 1 else BRONZE)
        lamps(g, b.face(0.9, 24, 30, z - 1, z + 1), rng, [(0, 0)], (0.8, 3.0), 1.0, (0.5, 1), lift=0.12)
        duct(g, [b.at(4.9, 48, z), b.at(4.9, 58, z), b.at(4.9, 62, z + 3), b.at(4.9, 90, z + 3)], 1.1, 6, BARE if i % 2 else BRONZE, collars=1, least=20)
    for y in (18.4, 46.6):
        slab(g, (3.2, 1.6, Z1 - Z0), move(WALL + 1.4, y, 0), BLACK)
    rack = b.face(6.6, 55, 90, Z0, Z1)
    greebles(g, rack, rng, 5, (5, 12), (1.2, 4.4), codes=(BLACK, BLACK, MACHINERY, BRONZE))
    panel = b.face(1.2, 56, 74, -15.5, -4.5)
    tray(g, panel, panel.outline, 0.4, 1.0, 1.2, BRONZE, RUBBER)
    lamps(g, panel, rng, [(a, q) for a in (-5, -1.7, 1.6, 4.9) for q in (-3.1, 0, 3.1)], (2.2, 1.6), 0.8, (0.3, 0.9), lift=-0.6)
    return b


def bay_turbine():
    """A fan as high as a house, light behind its blades, and the lit rooms of its crew above."""
    b = Bay("wall_c")
    g = b.geo
    c = b.at(0, 31.5, 0)
    m = look(c, (-1, 0, 0), UP)
    lathe(g, [(-9, 14.6), (-2.0, 14.6), (0.0, 15.2), (1.5, 16.0), (1.5, 17.2), (0.2, 18.4), (-3, 18.6)], m, 24, codes=[MACHINERY, BLACK, BRONZE, BRONZE, BLACK, BLACK], wear=[0, 0, 0.6, 0.6, 0.6, 0.5, 0], cap=(False, False), tone=0.5)
    lathe(g, [(-8.6, 14.5), (-8.4, 9.5), (-8.2, 3)], m, 24, codes=[STRIP, STRIP], emit=[0.16, 0.5, 0.95], cap=(False, False))
    for k in range(9):
        t = 2 * math.pi * k / 9
        d, w = vec(0, math.cos(t), math.sin(t)), vec(0, -math.sin(t), math.cos(t))
        rows = [[c + d * r + w * (s * h) + vec(4.6 - s * tw, 0, 0) for s in (-1, 0, 1)] for r, h, tw in ((3.4, 0.9, 1.7), (8.5, 1.7, 1.6), (14.2, 2.3, 1.2))]
        sheet(g, rows, 0.45, BLACK if k % 3 else BRONZE, tone(rng))
    lathe(g, [(-6.5, 4.2), (-2.2, 4.0), (-1.0, 2.8), (-0.7, 1.4), (-0.7, 0)], m, 14, codes=[BLACK, BRONZE, BLACK, STRIP], wear=[0, 0.6, 0.6, 0, 0], emit=[0, 0, 0, 0.6, 1], cap=(False, False))
    for s in (1, -1):  # spandrels around the ring
        for y0, y1 in ((0.4, 13), (50, 41)):
            z = s * 17.8
            f = Face([b.at(0.4, y0, z), b.at(0.4, y1, z), b.at(0.4, y1 + (y0 - y1) * 0.45, s * 12.5), b.at(0.4, y0, s * 7.0)], (-1, 0, 0), UP)
            plate(g, f, f.outline, [(0, -5, 0), (0, 0.5, 0.7), (0.4, 0.9, 1)], BLACK, tone=tone(rng))
    rooms = b.face(1.2, 55.5, 90, Z0, Z1, 1.2)
    armour(g, rooms, rng, (8.6, 18), height=(0.3, 0.8), gap=0.25, bevel=0.25, base=-3.0, merge=0)
    for a in (-11.5, -4.0, 3.6):
        lump(g, rooms, a, 0, (3.6, 31), 1.5, BLACK, 0.4, tone(rng))
        lamps(g, rooms, rng, [(a, q) for q in np.arange(-14, 14.1, 2.8)], (2.0, 1.7), 0.72, (0.25, 0.85), lift=1.6)
    return b


def bay_gate():
    """Closed gate of a hangar in a frame of light."""
    b = Bay("wall_d")
    g = b.geo
    frame = b.face(0.0, 0.4, 47, -16.6, 16.6)
    tray(g, frame, [frame.flat(b.at(0, y, z)) for y, z in ((0.4, -16.6), (36, -16.6), (47, -8), (47, 8), (36, 16.6), (0.4, 16.6))], 1.2, 2.6, 3.6, BLACK, BLACK, base=-6)
    leaf = b.face(2.3, 1.4, 43.5, -13.2, 13.2)
    for s in (1, -1):
        for i, y in enumerate((1.6, 12.2, 22.8, 33.4)):
            top = min(y + 10.0, 43)
            cut = 13.2 if top < 36 else 9.5
            ps = [leaf.flat(b.at(2.3, *p)) for p in ((y, s * 0.4), (y, s * 13.0), (top, s * cut), (top, s * 0.4))]
            plate(g, leaf, ps, [(0, -1, 0), (0, 0.5, 0.7), (0.3, 0.8, 1)], BRONZE if i == 1 else BLACK, tone=tone(rng))
        for y in (7, 17.5, 28):
            q = [leaf.flat(b.at(2.3, *p)) for p in ((y - 3.0, s * 2.2), (y - 1.6, s * 2.2), (y + 4.0, s * 9.5), (y + 2.6, s * 9.5))]
            plate(g, leaf, q, [(0, 0, 0), (0, 1.0, 0)], RUBBER, fill_code=STRIP, emit=0.75)
        jamb = b.face(-0.9, 2, 35, s * 15.3 - 0.8, s * 15.3 + 0.8)
        slit(g, jamb, 0, 0, 30, 0.9, high=0.25, frame=0.35, emit=1.0)
    lamps(g, b.face(-0.9, 44, 47, -7, 7), rng, [(0, q) for q in np.arange(-6, 6.1, 2.4)], (1.4, 1.0), 1, (0.6, 1), lift=0.4)
    high = b.face(0.8, 55, 90, Z0, Z1, 1.4)
    armour(g, high, rng, (12, 12), height=(0.4, 1.1), gap=0.3, bevel=0.3, base=-3.0, gone=0.18)
    for q in (-12, 12):
        slit(g, high, 0, q, 24, 1.0, high=0.45, frame=0.8, over=1.1)
    return b


def bay_radiator():
    """Upright fins, with the heat of the reactors in the slots between them."""
    b = Bay("wall_e")
    g = b.geo
    b.pipes(((3.2, 3.4, 2.3, BRONZE), (2.8, 9.0, 2.0, BLACK)))
    glow = b.back(6.5, 14, 90, Z0, Z1, RUBBER)
    for i in range(9):
        z = Z0 + (Z1 - Z0) * (i + 0.5) / 9
        w = 1.35
        y0, y1 = (14, 88) if i % 2 == 0 else (17, 84)
        blade = Body([[b.at(0.6 + (0.9 if i % 2 else 0), y0 + 5, z - w * 0.6), b.at(0.6 + (0.9 if i % 2 else 0), y1 - 7, z - w * 0.6), b.at(7, y1, z - w), b.at(7, y0, z - w)],
                      [b.at(0.6 + (0.9 if i % 2 else 0), y0 + 5, z + w * 0.6), b.at(0.6 + (0.9 if i % 2 else 0), y1 - 7, z + w * 0.6), b.at(7, y1, z + w), b.at(7, y0, z + w)]])
        blade.core(g, 0, BLACK if i % 4 else BRONZE, tone(rng), ends=(True, True))
        if i:
            zz = z - (Z1 - Z0) / 18
            q, r = glow.flat(b.at(6.5, 38, zz))
            slit(g, glow, q, r, 38, 1.0, high=0.4, frame=0.3, code=RUBBER, emit=0.55 if i % 2 else 0.8)
            q, r = glow.flat(b.at(6.5, 73, zz))
            slit(g, glow, q, r, 24, 1.0, high=0.4, frame=0.3, code=RUBBER, emit=0.35)
    for y in (30, 70):
        slab(g, (2.4, 2.2, Z1 - Z0), move(WALL + 1.0, y, 0), BLACK)
        slab(g, (0.4, 0.9, Z1 - Z0), move(WALL - 0.3, y, 0), BRONZE)
    return b


def bay_reactor():
    """Beside a reactor: mains as thick as a ship come down the wall and lead to it."""
    b = Bay("wall_r")
    g = b.geo
    for z in (-10.5, 10.5):
        path = [b.at(5.0, 90, z), b.at(5.0, 14, z), b.at(1.0, 3.2, z)]
        duct(g, path, 4.6, 12, BLACK, collars=0)
        for y in (20, 33, 46, 62, 76):
            lathe(g, [(-1.4, 4.6), (-1.2, 5.5), (-0.5, 5.5), (-0.4, 5.2), (0.4, 5.2), (0.5, 5.5), (1.2, 5.5), (1.4, 4.6)], look(b.at(5.0, y, z), UP, (0, 0, 1)), 12, codes=[BRONZE, BRONZE, None, STRIP, None, BRONZE, BRONZE],
                  wear=[0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0], emit=[0, 0, 0, 0.9, 0.9, 0, 0, 0], cap=(False, False))  # fmt: skip
        lathe(g, [(-1.2, 5.9), (0.8, 5.9), (1.4, 5.2), (1.4, 4.4)], look(b.at(1.2, 3.4, z), (-0.35, 1, 0)), 14, BRONZE, wear=[0.5, 0.6, 0.6, 0], cap=(False, False))
    mid = b.face(0.6, 4, 90, -4.6, 4.6)
    armour(g, mid, rng, (14, 9.5), height=(0.4, 1.0), gap=0.3, bevel=0.3, base=-5.0, merge=0)
    slit(g, mid, 0, 0, 70, 1.4, high=0.5, frame=1.0, over=1.0, emit=1.0)
    for s in (1, -1):
        lamps(g, mid, rng, [(a, s * 3.4) for a in np.arange(-38, 39, 5.4)], (0.9, 1.5), 0.8, lift=1.1)
    return b


def bay_bridge():
    """Pier under a bridge: steps that come forward towards the top."""
    b = Bay("wall_g")
    g = b.geo
    b.pipes()
    for i, (y0, y1, w, d) in enumerate(((14.5, 36, 9.0, 2.6), (36, 60, 10.5, 1.2), (60, 84, 12.5, -0.4))):
        pier = tower([(y, [(WALL + d + e, w - e), (WALL + d + e, -w + e), (WALL + 9, -w + e), (WALL + 9, w - e)]) for y, e in ((y0, 1.4), (y0 + 2.4, 0), (y1, 0))])
        pier.core(g, 0, BLACK)
        f = pier.face(1, 0, UP)
        armour(g, f, rng, (11, 9), height=(0.3, 0.9), gap=0.3, bevel=0.3, base=-0.5)
        slit(g, f, 0, 0, y1 - y0 - 9, 1.8 - 0.3 * i, high=0.5, frame=0.8, over=0.9)
        pier.band(g, [("up", 1, k) for k in (0, 1)] + [("around", 1, 0)], 0.9, 0.45, rng=rng)
    for s in (1, -1):
        side = b.face(3.4, 15, 90, s * 15.2 - 2.4, s * 15.2 + 2.4)
        armour(g, side, rng, (12, 5), height=(0.2, 0.8), gap=0.25, bevel=0.25, base=-3)
        lamps(g, side, rng, [(a, 0) for a in np.arange(-33, 34, 4.4)], (1.2, 1.4), 0.7, lift=0.9)
    return b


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
                bay = BAYS[kind]()
                counted(bay.geo, name)
                used[kind] = place(z, left)
                HOME[name] = used[kind]
            else:
                n = sum(1 for k in model.copies if k.startswith(name)) + 2
                model.copy(f"{name}_{n}", name, place(z, left) @ np.linalg.inv(used[kind]))


HOME = {}  # where the first module of each kind stands; its geometry moves there at the end


# --- floor ----------------------------------------------------------------------------------


def floor_plain(name, seed):
    """Conduits in a channel between two lines of light, decks with hatches at either side."""
    g = model.part(name)
    r = np.random.default_rng(seed)
    bed = flat(-WALL - 4, WALL + 4, -HALF, HALF, -3.0)
    plate(g, bed, bed.outline, [(0, -1, 0), (0, 0, 0)], MACHINERY)
    for x, y, rad, code in ((-4.4, -1.2, 2.5, BLACK), (4.4, -1.2, 2.5, BLACK), (0, -1.6, 1.2, BRONZE), (0, -0.4, 0.5, BARE)):
        duct(g, [(x, y, -HALF), (x, y, HALF)], rad, 8, code, collars=2 if rad > 1 else 0)
    slab(g, (17, 1.6, 2.2), move(0, 0.0, -HALF + 4), BLACK)
    for s in (1, -1):
        curb = flat(s * 9 if s > 0 else -13.4, 13.4 if s > 0 else -9, -HALF, HALF, 0.0)
        c = (curb.outline[0][1] + curb.outline[2][1]) / 2
        lump(g, curb, 0, 0, (STEP, 4.4), 0.7, BLACK, 0.4, base=-3)
        slit(g, curb, 0, c, STEP - 1.2, 1.0, high=0.25, frame=0.5, over=0.7, emit=0.9)
        deck = flat(s * 13.6 if s > 0 else -59, 59 if s > 0 else -13.6, -HALF, HALF, 0.0)
        hatch = (r.uniform(-12, 12), r.uniform(-12, 12))
        armour(g, deck, r, (15, 15), height=(-0.8, 0.35), gap=0.3, bevel=0.25, base=-3.0, merge=0.25, gone=0.12, skip=lambda a, b, h=hatch: abs(a - h[0]) < 6 and abs(b - h[1]) < 6)
        tray(g, deck, rect(hatch[0] - 5.4, hatch[0] + 5.4, hatch[1] - 5.4, hatch[1] + 5.4), 0.7, 1.2, 1.4, BRONZE, RUBBER, base=-3)
        lamps(g, deck, r, [(hatch[0] + q, hatch[1] + w) for q in (-2.4, 0, 2.4) for w in (-2.2, 2.2)], (3.0, 1.2), 0.85, (0.3, 0.8), lift=-0.4)
        for k in range(2):
            a, b = r.uniform(-17, 17), r.uniform(-19, 19)
            lump(g, deck, a, b, (r.uniform(3, 8), r.uniform(3, 7)), 1.2, (BLACK, MACHINERY)[k], 0.25, tone(r))
        # Chevrons that point to the next reactor
        for k in range(2):
            z = -8 + 14 * k
            ps = [deck.flat(vec(s * x, 0, z + dz)) for x, dz in ((17.0, 0), (17.0, 1.8), (22.5, 5.0), (22.5, 3.2))]
            plate(g, deck, ps, [(0, -0.6, 0), (0, 0.45, 0)], RUBBER, fill_code=STRIP, emit=0.55)


def floor_reactor():
    """Where a reactor stands: mains from both walls, a stepped socket that is finished without it."""
    g = model.part("floor_r")
    bed = flat(-WALL - 4, WALL + 4, -HALF, HALF, -3.0)
    plate(g, bed, bed.outline, [(0, -1, 0), (0, 0, 0)], MACHINERY)
    base = tower([(-3.0, ring_of(24.5, 16, 11.25)), (0.4, ring_of(23.6, 16, 11.25)), (1.4, ring_of(22.4, 16, 11.25)), (1.4, ring_of(19.4, 16, 11.25)), (3.2, ring_of(18.4, 16, 11.25)), (3.2, ring_of(13.2, 16, 11.25))])
    base.core(g, 0, BLACK, ends=(False, False))
    for k in range(16):
        f = base.face(2, k, None)
        if k % 2:
            lump(g, f, 0, 0, (2.2, 6.4), 0.5, BRONZE, 0.2, tone(rng, 0.6))
        else:
            slit(g, f, 0, 0, 5.0, 0.9, across=True, high=0.2, frame=0.4)
    # The pit under it, with torn feeds around a dull glow
    lathe(g, [(-2.9, 0), (-2.9, 13.4), (3.2, 13.4), (2.6, 12.6), (-1.6, 11.8), (-2.4, 7.0), (-2.6, 0)], look((0, 0, 0), UP, (0, 0, 1)), 18, codes=[HIDDEN, HIDDEN, BRONZE, HOT, MACHINERY, STRIP], wear=[0, 0, 0.6, 0.8, 0, 0, 0], emit=[0, 0, 0, 0, 0, 0.08, 0.4],
          cap=(False, False))  # fmt: skip
    for k in range(7):
        t = 2 * math.pi * k / 7 + 0.3
        d = vec(math.cos(t), 0, math.sin(t))
        duct(g, [d * 12 + UP * 0.6, d * 9.4 + UP * (2.0 + (k % 3)), d * (8.0 - k % 2) + UP * (3.4 + (k % 3))], 0.75, 6, (BRONZE, BARE, HOT)[k % 3], ends=True)
    for s in (1, -1):
        for z in (-10.5, 10.5):
            duct(g, [(s * 65.5, 3.0, z), (s * 60, -0.9, z), (s * 34, -0.9, z), (s * 25, -0.9, z * 0.72), (s * 19, -0.9, z * 0.72)], 3.6, 10, BLACK, collars=0)
            for x in (54, 44, 34):
                lathe(g, [(-1.0, 3.5), (-0.9, 4.3), (0.9, 4.3), (1.0, 3.5)], look((s * x, -0.9, z), (1, 0, 0)), 10, BRONZE, wear=[0, 0.5, 0.5, 0], cap=(False, False))
            lane = flat(min(s * 27, s * 58), max(s * 27, s * 58), z - 0.6, z + 0.6, 2.7)
            slit(g, lane, 0, 0, 29, 0.8, across=True, high=0.25, frame=0.3)
        for z0, z1 in ((-HALF, -15.6), (-5.6, 5.6), (15.6, HALF)):
            deck = flat(min(s * 25, s * 59), max(s * 25, s * 59), z0, z1, 0.0)
            armour(g, deck, rng, (12, 12), height=(-0.8, 0.35), gap=0.3, bevel=0.25, base=-3.0, gone=0.1)
        deck = flat(min(s * 0.5, s * 24.6), max(s * 0.5, s * 24.6), 0, 1, 0)
        for z in (-1, 1):
            ps = [(s * 9, z * HALF), (s * 24.6, z * HALF), (s * 24.6, z * 12), (s * 18.5, z * 18.2), (s * 9, z * 21.6)]
            f = Face([(x, 0, zz) for x, zz in ps], UP, (0, 0, 1))
            plate(g, f, f.outline, [(0.2, -3, 0), (0.2, 0.2, 0.7), (0.5, 0.5, 1)], BLACK, tone=tone(rng))


def floors():
    floor_plain("floor_a", 1)
    floor_plain("floor_b", 2)
    floor_reactor()
    for n in ("floor_a", "floor_b", "floor_r"):
        counted(model.part(n), n)
    seen = {}
    zs = [-390 + STEP * i for i in range(19)]
    for i, z in enumerate(zs):
        kind = "r" if z in REACTORS else "ab"[i % 2]
        # Turned round every other time; the chevrons always point down the trench.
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
    b = Bay.__new__(Bay)
    b.geo, b.name = g, "mouth"
    b.back(8.0, 0, HIGH, -18.75, 18.75)
    for i, z in enumerate((-13.5, -4.5, 4.5, 13.5)):
        d = -1.4 if i in (0, 3) else -0.6
        rib = tower([(y, [(WALL + d + e, z + w), (WALL + d + e, z - w), (WALL + 9, z - w), (WALL + 9, z + w)]) for y, e, w in ((-0.5, 0, 3.6), (8, 0, 3.4), (11, 1.2, 2.6), (88, 1.2, 2.6), (92, 0, 3.4), (100.4, 0, 3.6))])
        rib.core(g, 0, BLACK)
        f = rib.face(2, 0, UP)
        slit(g, f, 0, 0, 68, 1.5, high=0.4, frame=0.7, emit=1.0)
        rib.band(g, [("up", j, k) for j in (0, 4) for k in (0, 1)] + [("up", 2, k) for k in (0, 1)], 0.7, 0.35, rng=rng)
        for j in (0, 4):
            lump(g, rib.face(j, 0, UP), 0, 0, (5.6, 4.6), 0.5, BRONZE, 0.2, tone(rng, 0.6))
    for z in (-9, 0, 9, -17.6, 17.6):
        f = b.face(3.0, 2, 98, z - (1.7 if abs(z) < 10 else 1.0), z + (1.7 if abs(z) < 10 else 1.0))
        armour(g, f, rng, (16, 4), height=(0.2, 1.0), gap=0.25, bevel=0.25, base=-3)
        lamps(g, f, rng, [(a, 0) for a in np.arange(-44, 45, 8)], (1.4, 1.4), 0.7, lift=1.1)
    HOME["mouth"] = move(0, 0, -431.25)
    model.copy("mouth_2", "mouth", place(-431.25, True) @ np.linalg.inv(HOME["mouth"]))
    # The last rib at the far end
    e = model.part("end_rib")
    rib = tower([(y, [(WALL + d, 450), (WALL + d, 438.2), (WALL + 10, 438.2), (WALL + 10, 450)]) for y, d in ((-0.5, -1.6), (12, -1.4), (15, 0), (84, 0), (88, -1.6), (100.4, -1.6))])
    rib.core(e, 0, BLACK)
    slit(e, rib.face(2, 0, UP), 0, 0, 62, 2.0, high=0.4, frame=1.0)
    rib.band(e, [("up", j, k) for j in (0, 4) for k in (0, 1)], 0.8, 0.4, rng=rng)
    model.copy("end_rib_2", "end_rib", move(0, 0, 444.1) @ rotate("y", 180) @ move(0, 0, -444.1))


def facade():
    """Front of one half: buttresses around tall windows, rows of small lamps up to the edge."""
    g = model.part("facade")
    z = -END
    x0, x1 = WALL, OUT

    def f(y0, y1, xa, xb, d=0.0):
        return Face([(xa, y0, z - d), (xb, y0, z - d), (xb, y1, z - d), (xa, y1, z - d)], (0, 0, -1), UP)

    whole = f(DEEP + 6, HIGH, x0, x1)
    plate(g, whole, whole.outline, [(0, -1, 0), (0, 0, 0)], MACHINERY)
    for y0, y1, cell in ((DEEP + 6, -4, (27, 30)), (0, 62, (31, 17)), (66, HIGH - 1, (16, 24))):
        face = f(y0, y1, x0 + 1, x1 - 1)
        armour(g, face, rng, cell, height=(0.6, 1.8), gap=0.4, bevel=0.45, base=-1, merge=0.15)
        decks_of_lamps(g, face, rng, np.arange(-(y1 - y0) / 2 + 5, (y1 - y0) / 2 - 3, 6.2), np.arange(-56, 57, 3.6), (1.2, 1.5), 1.9, 0.42)
    belt = f(-3.4, 1.4, x0, x1)
    lump(g, belt, 0, 0, (4.4, x1 - x0), 2.6, BRONZE, 0.7, 0.55)
    slit(g, belt, 0, 0, x1 - x0 - 8, 0.9, across=True, high=0.4, frame=0.5, over=2.6)
    middle = (x0 + x1) / 2
    for i, x in enumerate((x0 + 6, middle - 24, middle + 24, x1 - 6)):  # buttresses
        outer = i in (0, 3)
        w = 5.6 if outer else 4.2
        top = 104 if outer else 74
        b = Body([[(x + dx, y, z - d) for dx, d in ((-w, -1), (-w, dd - 1.4), (-w + 1.6, dd), (w - 1.6, dd), (w, dd - 1.4), (w, -1))] for y, dd in ((-54, 2.6), (-40, 3.2), (top - 12, 3.0), (top, 1.2))])
        b.core(g, 0, BLACK)
        face = b.face(1, 2, UP)
        slit(g, face, 8 if outer else 2, 0, 74 if outer else 60, 2.2 if outer else 1.4, high=0.5, frame=1.1, emit=1.0)
        b.band(g, [("up", 1, k) for k in (2, 3)] + [("around", 2, 2)], 0.9, 0.4, rng=rng)
    big = f(8, 60, middle - 17, middle + 17)
    tray(g, big, [big.flat((x, y, z)) for x, y in ((middle - 16, 8), (middle - 16, 46), (middle, 62), (middle + 16, 46), (middle + 16, 8))], 3.0, 3.0, 2.6, BRONZE, RUBBER)
    for q in (-10.5, -3.5, 3.5, 10.5):
        a, b = big.flat((middle + q, 30 + (4 if abs(q) < 5 else 0), z))
        slit(g, big, a, b, 38 + (8 if abs(q) < 5 else 0), 3.0, high=0.4, frame=0.6, over=0.6, code=BLACK, emit=0.7)
    for a in (-12, 2, 14):
        slab(g, (30, 1.6, 1.2), big.spot(a, 0, 1.6), BLACK)
    for name, m in (("facade_2", move(-250, 0, 0)), ("facade_3", rotate("y", 180)), ("facade_4", rotate("y", 180) @ move(-250, 0, 0))):
        model.copy(name, "facade", m)


def sill():
    """Under the mouth: a ram with arrows of light that lead in."""
    g = model.part("sill")
    z = -END
    ram = Body([[(x * k, y, z - d) for x, d in ((-WALL, -1), (-WALL, 0.2), (-26, dd), (26, dd), (WALL, 0.2), (WALL, -1))] for y, dd, k in ((DEEP + 6, 0.3, 1.0), (-44, 1.6, 1), (-8, 2.6, 1.0), (0.4, 0.6, 1.0))])
    ram.core(g, 0, MACHINERY)
    for k in (1, 2, 3):
        for i in range(3):
            face = ram.face(i, k, UP)
            armour(g, face, rng, (18, 17), height=(0.3, 1.0), gap=0.35, bevel=0.35, base=-0.6)
    front = ram.face(1, 2, UP)
    for i in range(4):
        y = -14 + 8.4 * i
        for s in (1, -1):
            ps = [(y, s * 0.4), (y + 2.6, s * 0.4), (y - 3.4 + 0.0, s * (15 - 2 * i)), (y - 6.0, s * (15 - 2 * i))]
            plate(g, front, ps, [(0, -0.4, 0), (0, 1.5, 0)], RUBBER, fill_code=STRIP, emit=0.4 + 0.18 * i)
    for k in (1, 3):
        face = ram.face(1, k, UP)
        decks_of_lamps(g, face, rng, np.arange(-15, 16, 5.8), np.arange(-16, 17, 3.2), (1.2, 1.5), 1.1, 0.45)
    edge(g, (-WALL, 0.4, z - 0.6), (WALL, 0.4, z - 0.6), UP, vec(0, 0, -1), 1.4, 0.5)
    model.copy("sill_2", "sill", rotate("y", 180))
    # Threshold: the 37 m of floor before the first module, and the 7 m behind the last one
    g = model.part("threshold")
    for z0, z1, step in ((-END, -412.5, 12.5), (442.5, END, 7.5)):
        deck = flat(-WALL - 4, WALL + 4, z0, z1, 0.0)
        plate(g, deck, deck.outline, [(0, -3, 0), (0, -0.8, 0)], MACHINERY)
        armour(g, deck, rng, (step, 21), height=(-0.3, 0.4), gap=0.3, bevel=0.25, base=-1, merge=0.15)
        for s in (1, -1):
            slit(g, deck, 0, s * 11.2, z1 - z0 - 1, 1.0, high=0.25, frame=0.5, over=0.45, emit=0.9)
    deck = flat(-WALL, WALL, -END, -412.5, 0.0)
    for i in range(4):
        for s in (1, -1):
            ps = [deck.flat(vec(s * x, 0, -446 + 8.4 * i + dz)) for x, dz in ((0.5, 3.4), (0.5, 6.0), (8.4, 1.6), (8.4, -1.0))]
            plate(g, deck, ps, [(0, -0.6, 0), (0, 0.6, 0)], RUBBER, fill_code=STRIP, emit=0.95 - 0.16 * i)


# --- outside --------------------------------------------------------------------------------

LONG = 75.0


def corners():
    """Keeps on the four corners. They give the block the outline of a castle, and flank the way in."""
    g = model.part("corner")
    c = move(164, 0, -423)
    keep = tower([(100, octagon(18, 24, 5)), (124, octagon(16.5, 22, 5)), (128, octagon(18.5, 24, 5.5)), (134, octagon(18.5, 24, 5.5)), (137, octagon(13, 17, 4)), (146, octagon(9.5, 12, 3.4))], c)
    keep.core(g, 0.5)
    for k in range(8):
        f = keep.face(0, k, UP)
        width = float(np.ptp([p[1] for p in f.outline]))
        armour(g, f, rng, (11, 13), height=(0.3, 1.0), gap=0.3, bevel=0.3, base=-0.8)
        if width > 12:
            for q in np.arange(-width / 2 + 7, width / 2 - 6, 8):
                slit(g, f, 0, q, 17, 1.3, high=0.4, frame=0.7, over=0.9)
        lump(g, keep.face(2, k, UP), 0, 0, (4.4, float(np.ptp([p[1] for p in keep.face(2, k).outline])) - 1), 0.8, BRONZE if k % 2 else BLACK, 0.3, tone(rng, 0.55))
        lamps(g, keep.face(4, k, UP), rng, [(a, b) for a in (-2.6, 1.0) for b in np.arange(-width / 2 + 3.4, width / 2 - 3, 3.2)], (1.6, 1.4), 0.6, (0.4, 1), lift=0.2)
    keep.band(g, [("up", i, k) for i in (0, 2) for k in range(8)] + keep.hoop(4), 0.8, 0.4, rng=rng)
    for x, z, h in ((160, -428, 24), (168, -418, 15)):
        lathe(g, [(0, 0.9), (h * 0.5, 0.6), (h, 0.1)], look((x, 145, z), UP, (0, 0, 1)), 6, BLACK)
    for i, m in enumerate((move(-328, 0, 0), rotate("y", 180), rotate("y", 180) @ move(-328, 0, 0))):
        model.copy(f"corner_{i + 2}", "corner", m)


def outside():
    """Sheer outer wall, 75 m of it: slabs as large as a freighter, slits, and windows that show how
    large they are."""
    for name, seed in (("side_a", 5), ("side_b", 6)):
        g = model.part(name)
        r = np.random.default_rng(seed)

        def f(y0, y1, z0, z1, deep=0.0, lean=0.0):
            return Face([(OUT - deep, y0, z0), (OUT - deep, y0, z1), (OUT - deep - lean, y1, z1), (OUT - deep - lean, y1, z0)], (1, 0, 0), UP)

        h = LONG / 2
        whole = f(DEEP + 14, 86, -h, h, 1.0)
        plate(g, whole, whole.outline, [(0, -1, 0), (0, 0, 0)], MACHINERY)
        slope = Face([(OUT - 1, 86, -h), (OUT - 1, 86, h), (OUT - 10, HIGH + 1, h), (OUT - 10, HIGH + 1, -h)], (1, 0.6, 0), UP)
        under = Face([(OUT - 1, DEEP + 14, -h), (OUT - 1, DEEP + 14, h), (OUT - 16, DEEP, h), (OUT - 16, DEEP, -h)], (1, -1, 0), UP)
        for face in (slope, under):
            armour(g, face, r, (20, 25), height=(0.4, 1.2), gap=0.4, bevel=0.4, base=-1.4)
        for y0, y1, cell in ((DEEP + 14, -5, (22, 25)), (1, 48, (24, 19)), (51, 86, (18, 25))):
            face = f(y0, y1, -h, h, 1.0)
            armour(g, face, r, cell, height=(0.4, 1.7), gap=0.4, bevel=0.4, base=-1, merge=0.2, gone=0.05)
            rows = np.arange(-(y1 - y0) / 2 + 4, (y1 - y0) / 2 - 2, 6.2)
            decks_of_lamps(g, face, r, rows, np.arange(-h + 2.5, h - 1, 3.6), (1.2, 1.5), 1.8, 0.36)
        belt = f(-4.4, 0.6, -h, h, 1.0)
        lump(g, belt, 0, 0, (4.6, LONG - 0.4), 2.2, BRONZE, 0.6, tone(r, 0.55, 0.1))
        for q in ((-24, 0, 24) if name == "side_a" else (-14, 14)):
            col = Body([[(OUT + d, y, q + w * s) for d, s in ((-2, 1), (0.6, 1), (1.6, 0.6), (1.6, -0.6), (0.6, -1), (-2, -1))] for y, w in ((-46, 3.4), (70, 3.0), (84, 2.0))])
            col.core(g, 0, BLACK)
            slit(g, col.face(0, 2, UP), 16, 0, 62 if name == "side_a" else 44, 1.1, high=0.35, frame=0.6)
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


TOWERS = (-380, -120, 0, 130, 260, 390)  # gun towers stand at x +-92 there


def decks():
    """Upper side: plain slabs where the guns stand, a ridge of blockhouses along the outer edge."""
    g = model.part("deck")
    h = LONG / 2
    deck = flat(WALL + 8, OUT - 10, -h, h, HIGH)
    plate(g, deck, deck.outline, [(0, -1, 0), (0, -0.2, 0)], MACHINERY)
    inner = flat(WALL + 8, 146, -h, h, HIGH)
    armour(g, inner, rng, (25, 24), height=(-0.1, 0.4), gap=0.4, base=-1, merge=0.2, plain=True)
    for x in (120.0,):
        a, b = inner.flat((x, HIGH, 0))
        slit(g, inner, a, b, LONG - 10, 1.2, high=0.2, frame=0.6, over=0.4, emit=0.7)
    for z in (-24, 24):
        a, b = inner.flat((134, HIGH, z))
        tray(g, inner, rect(a - 5, a + 5, b - 5, b + 5), 0.8, 1.2, 1.0, BRONZE, RUBBER)
        lamps(g, inner, rng, [(a + p, b + q) for p in (-2, 2) for q in (-2, 2)], (1.6, 1.6), 0.8, lift=0.1)
    # The ridge: a body of its own in the simulation, 6 m high
    ridge = Body([[(147, HIGH - 0.5, z), (148.4, HIGH + 4.6, z), (150.5, HIGH + 6, z), (171, HIGH + 6, z), (177, HIGH - 0.5, z)] for z in (-h, h)])
    ridge.core(g, 0.4, MACHINERY, ends=(True, True))
    for k, cell in ((0, (18.7, 6)), (2, (18.7, 21)), (3, (18.7, 9))):
        armour(g, ridge.face(0, k, (0, 0, 1)), rng, cell, height=(0.2, 1.0), gap=0.35, bevel=0.35, base=-0.8, merge=0.15)
    wall = ridge.face(0, 0, (0, 0, 1))
    lamps(g, wall, rng, [(a, q) for a in np.arange(-34, 35, 3.4) for q in (0.2,)], (1.5, 1.3), 0.7, lift=1.1)
    for z in (-22, 14):  # blockhouses and vents on the ridge
        house = Body([[(x, y, z + w) for x, w in ((153 + e, -9 + e), (171 - e, -9 + e), (171 - e, 9 - e), (153 + e, 9 - e))] for y, e in ((HIGH + 5, 0), (HIGH + 8.2, 0.5), (HIGH + 9.2, 1.8))])
        house.core(g, 0, BLACK)
        for k in (0, 2, 3):
            lamps(g, house.face(0, k, UP), rng, [(0.2, q) for q in np.arange(-6, 6.1, 3)], (1.7, 1.3), 0.7, (0.4, 1), lift=0.15)
    lathe(g, [(0, 1.0), (14, 0.7), (30, 0.12)], look((160, HIGH + 6, 34), UP, (0, 0, 1)), 5, BLACK)
    lathe(g, [(14.2, 0.9), (15.6, 0)], look((160, HIGH + 6, 34), UP, (0, 0, 1)), 5, SIGNAL, emit=[1, 1], cap=(False, False))
    zs = [-412.5 + LONG * i for i in range(12)]
    for left in (False, True):
        for i, z in enumerate(zs):
            m = place(z, left)
            if "deck" not in HOME:
                HOME["deck"] = m
            else:
                model.copy(f"deck_{sum(1 for k in model.copies if k.startswith('deck')) + 2}", "deck", m @ np.linalg.inv(HOME["deck"]))


def bottom():
    """The keel from below: a floor of slabs with a spine of vents."""
    g = model.part("bottom")
    h = LONG
    whole = flat(-OUT + 15, OUT - 15, -h, h, DEEP, DOWN)
    plate(g, whole, whole.outline, [(0, -1, 0), (0, 0, 0)], MACHINERY)
    armour(g, whole, rng, (37.5, 42), height=(0.3, 2.0), gap=0.5, bevel=0.5, base=-1, merge=0.2, skip=lambda a, b: abs(b) < 24)
    for z in (-50, 0, 50):
        a, b = whole.flat((0, DEEP, z))
        tray(g, whole, rect(a - 21, a + 21, b - 20, b + 20), 2.6, 3.0, 2.4, BRONZE, RUBBER)
        for q in (-8, 0, 8):
            slab(g, (36, 2.6, 2.4), whole.spot(a + q, b, 1.0), BLACK)
        for q in (-4, 4):
            slit(g, whole, a + q, b, 32, 1.6, across=True, high=0.3, frame=0.3, over=0.4, code=RUBBER, emit=0.6)
    for x in (-110, 110):
        for z in np.arange(-66, 67, 12):
            a, b = whole.flat((x, DEEP, z))
            lamps(g, whole, rng, [(a, b + q) for q in (-18, -14, 14, 18)], (1.6, 1.6), 0.35, lift=2.1)
    HOME["bottom"] = move(0, 0, -375)
    for i in range(1, 6):
        model.copy(f"bottom_{i + 1}", "bottom", move(0, 0, 150 * i))


def bridge():
    """Crosses the trench between two reactors: from here one sees how far there is to go."""
    g = model.part("bridge")
    z0, z1 = -14, 14
    deck = Body([[(x, y, z) for y, z in ((100.4, z0 + 1.5), (98, z0), (87.5, z0), (84, z0 + 4), (84, z1 - 4), (87.5, z1), (98, z1), (100.4, z1 - 1.5))] for x in (-WALL - 3, WALL + 3)])
    deck.core(g, 0.6, MACHINERY)
    for k in (1, 5):
        f = deck.face(0, k, UP)
        armour(g, f, rng, (11, 16), height=(0.3, 0.8), gap=0.3, bevel=0.3, base=-0.8, merge=0.1)
        lamps(g, f, rng, [(a, q) for a in (-2.4, 0.6) for q in np.arange(-60, 61, 4)], (1.6, 1.4), 0.7, (0.4, 1), lift=0.9)
        lump(g, f, 3.9, 0, (1.8, 131), 1.1, BRONZE, 0.35, 0.6)
        for q in (-44, -22, 0, 22, 44):
            lump(g, f, 0, q, (10.5, 3.4), 1.6, BLACK, 0.5, tone(rng))
    for k in (0, 2, 4, 6):
        armour(g, deck.face(0, k, UP), rng, (6, 26), height=(0.2, 0.5), gap=0.3, bevel=0.25, base=-0.6, merge=0)
    low = deck.face(0, 3, (0, 0, 1))
    armour(g, low, rng, (10, 18), height=(0.1, 0.8), gap=0.35, bevel=0.3, base=-0.6)
    for q in (-33, 0, 33):
        slit(g, low, 0, q, 13, 2.4, high=0.4, frame=0.8, over=0.8, emit=0.9)
    armour(g, deck.face(0, 7, (0, 0, 1)), rng, (12.5, 22), height=(0, 0.3), gap=0.3, base=-0.6, plain=True)
    for s in (1, -1):  # brackets into the walls
        for z in (-9, 9):
            arm = Body([[(s * (WALL + 1), 60, z + w), (s * (WALL - 1.2), 66, z + w), (s * (WALL - 13), 84.5, z + w), (s * (WALL + 1), 84.5, z + w)] for w in (-1.4, 1.4)])
            arm.core(g, 0, BLACK)
            f = arm.face(0, 1, UP)
            lump(g, f, 0, 0, (18, 1.6), 0.5, BRONZE, 0.2, 0.6)
    HOME["bridge"] = move(0, 0, BRIDGES[0])
    model.copy("bridge_2", "bridge", move(0, 0, BRIDGES[1] - BRIDGES[0]))


# --- reactors -------------------------------------------------------------------------------

SUN = vec(0, 22, 0)


def ball_point(r, turn, side):
    """On a ball around the sun: `turn` runs around the x axis from above towards -z, `side` from the
    left pole (0) to the right one (180), in degrees."""
    t, s = math.radians(turn), math.radians(side)
    return SUN + vec(-math.cos(s), math.sin(s) * math.cos(t), -math.sin(s) * math.sin(t)) * r


def reactor():
    g = model.part("reactor_1")
    m = look(SUN, (1, 0, 0), UP)
    # The sun, with a brighter band around its waist
    R = 12.4
    lathe(g, [(R * math.sin(t), R * math.cos(t)) for t in np.linspace(-math.pi / 2 + 0.04, math.pi / 2 - 0.04, 15)], m, 32, HEART, emit=[1.0] * 15, cap=(False, False))
    # Cradle: the lower third of a shell, open towards the sides
    for i, (t0, t1) in enumerate(((122, 150), (150, 180), (180, 210), (210, 238))):
        for s0, s1 in ((30, 62), (62, 90), (90, 118), (118, 150)):
            ps = [ball_point(18.6, t, s) for t, s in ((t0, s0), (t1, s0), (t1, s1), (t0, s1))]
            f = Face(ps, sum(ps) / 4 - SUN)
            plate(g, f, f.outline, [(0.05, -0.9, 0), (0.05, 0.1, 0.7), (0.4, 0.45, 1)], BLACK if (i + s0) % 3 else BRONZE, tone=tone(rng))
    for t in (120, 240):  # its rim
        path = [ball_point(18.3, t, s) for s in np.linspace(28, 152, 9)]
        for p, q in zip(path, path[1:]):
            slab(g, (1.7, 1.5, float(np.linalg.norm(q - p)) + 0.2), look((p + q) / 2, q - p, (p + q) / 2 - SUN), BRONZE, 0.6)
    lathe(g, [(0, 15.5), (3.4, 11.5), (5.0, 9.0)], look((0, 1.0, 0), UP, (0, 0, 1)), 16, BLACK, cap=(False, False))
    for s in (1, -1):
        # Pylon: a horn that embraces the ball and carries the bearing of the lids
        pylon = Body([[(s * x, y + dy, z * w) for dy, z in ((0, 1), (0, -1))] + [(s * (x + t), y + dy, z * w * 0.7) for dy, z in ((0, -1), (0, 1))] for x, y, w, t in
                      ((7.8, 1.5, 8.0, 6.0), (12.2, 9, 7.2, 5.0), (16.4, 17, 6.4, 3.8), (16.4, 27, 6.0, 3.8), (12.4, 35, 4.6, 4.2), (6.6, 41.0, 2.8, 3.4), (1.8, 44.0, 0.5, 0.8))])  # fmt: skip
        pylon.core(g, 0, BLACK)
        for i in range(5):
            f = pylon.face(i, 2, UP)
            size = np.max(f.outline, 0) - np.min(f.outline, 0)
            lump(g, f, 0, 0, (size[0] - 0.8, size[1] * 0.72), 0.5, BRONZE if i in (0, 4) else BLACK, 0.2, tone(rng, 0.6))
            if i in (1, 2, 3):
                slit(g, f, 0, 0, size[0] - 2.6, 1.0, high=0.3, frame=0.4, over=0.5)
        pylon.band(g, [("up", i, k) for i in range(6) for k in (2, 3)], 0.5, 0.25, rng=rng)
        axle = look((s * 15.2, 22, 0), (s, 0, 0), UP)
        lathe(g, [(-1.6, 5.6), (-1.2, 6.4), (0.6, 6.4), (1.2, 5.8), (1.2, 4.2), (0.4, 3.8), (0.4, 0)], look((s * 15.6, 22, 0), (-s, 0, 0), UP), 18, codes=[BLACK, BRONZE, BRONZE, BLACK, BLACK, STRIP], wear=[0.4, 0.6, 0.6, 0.6, 0.4, 0, 0], emit=[0, 0, 0, 0, 0, 0.4, 0.9], cap=(False, False))
        lathe(g, [(4.0, 5.0), (5.6, 5.0), (6.2, 4.2), (6.2, 2.4), (5.6, 2.0), (5.6, 0)], axle, 18, codes=[BLACK, BRONZE, BLACK, BRONZE, LAMP], wear=[0, 0.6, 0.6, 0.6, 0, 0], emit=[0, 0, 0, 0, 0.4, 0.8], cap=(False, False))
    model.pivot("reactor_1", SUN)

    # Lids: two shells that turn about the axis of the pylons and slide into the cradle
    for name, way, r in (("cage_1_a", 1, 16.9), ("cage_1_b", -1, 15.9)):
        lid = model.part(name)
        turns = [2, 40, 78, 117]
        for t0, t1 in zip(turns, turns[1:]):
            for s0, s1 in ((30, 58), (58, 90), (90, 122), (122, 150)):
                ps = [ball_point(r, way * t, s) for t, s in ((t0, s0), (t1, s0), (t1, s1), (t0, s1))]
                f = Face(ps, sum(ps) / 4 - SUN, ball_point(r, way * t0, 90) - ball_point(r, way * t1, 90))
                tray(lid, f, f.shrunk(0.42), 0.35, 1.0, 0.5, BLACK if (t0 + s0) % 4 else BRONZE, BLACK, base=-0.5, shade=tone(rng))
                if 50 < s0 + 10 and s1 < 130:
                    slit(lid, f, 0, 0, 5.4, 0.9, high=0.2, frame=0.4, emit=0.8)
        for s in (30, 58, 90, 122, 150):
            path = [ball_point(r + 0.2, way * t, s) for t in np.linspace(0, 118, 7)]
            for p, q in zip(path, path[1:]):
                slab(lid, (0.95, 0.9, float(np.linalg.norm(q - p)) + 0.15), look((p + q) / 2, q - p, (p + q) / 2 - SUN), BRONZE, 0.6)
        for t in (0.6, 117.5):
            path = [ball_point(r + 0.2, way * t, s) for s in np.linspace(29, 151, 7)]
            for p, q in zip(path, path[1:]):
                slab(lid, (1.2, 1.1, float(np.linalg.norm(q - p)) + 0.2), look((p + q) / 2, q - p, (p + q) / 2 - SUN), BRONZE, 0.6)
        model.pivot(name, SUN)
    for name in ("reactor_1", "cage_1_a", "cage_1_b"):
        HOME[name] = move(0, 0, REACTORS[0])
        for i in (1, 2):
            model.copy(name.replace("_1", f"_{i + 1}", 1), name, move(0, 0, REACTORS[i] - REACTORS[0]))


# --- the great cannon -----------------------------------------------------------------------

CANNON = vec(-125, 150, -250)


def cannon():
    hull = model.part("hull")
    foot = move(CANNON[0], 0, CANNON[2])
    keep = tower([(99.0, octagon(25, 25, 8)), (103.5, octagon(25, 25, 8)), (106, octagon(20, 20, 6.5)), (122, octagon(16.5, 16.5, 5.5)), (126, octagon(18.5, 18.5, 6)), (130, octagon(18.5, 18.5, 6))], foot)
    keep.core(hull, 0.5)
    for k in range(8):
        wide = k % 2
        for i, size in ((0, 3.4), (1, 4.2), (4, 3.2)):
            f = keep.face(i, k)
            w = float(np.ptp([p[1] for p in f.outline]))
            lump(hull, f, 0, 0, (size, w - 1.2), 0.7, BRONZE if i == 4 else BLACK, 0.3, tone(rng, 0.55))
        f = keep.face(2, k, UP)
        armour(hull, f, rng, (8, 10), height=(0.3, 0.9), gap=0.25, bevel=0.25, base=-0.8)
        if wide:
            for q in (-6, 0, 6):
                slit(hull, f, 0.5, q, 11, 1.0, high=0.35, frame=0.6, over=0.9)
        else:
            lamps(hull, f, rng, [(a, 0) for a in (-5, -2, 1, 4)], (1.4, 1.2), 0.9, lift=1.0)
    keep.band(hull, [("up", i, k) for i in (2, 3, 4) for k in range(8)] + keep.hoop(5), 0.7, 0.35, rng=rng)
    for k in range(4):  # buttresses at the corners
        t = math.radians(45 + 90 * k)
        d, w = vec(math.sin(t), 0, math.cos(t)), vec(math.cos(t), 0, -math.sin(t))
        c = foot[:3, 3]
        wing = Body([[c + d * r + w * s * h + UP * y for r, y, h in ((18, 100, 2.4), (33, 100, 2.4), (32, 104, 2.2), (21, 121, 1.4), (17, 122, 1.4))] for s in (-1, 1)])
        wing.core(hull, 0, BLACK)
        f = wing.face(0, 2, UP)
        lump(hull, f, 0, 0, (17, 2.4), 0.5, BRONZE, 0.25, 0.6)
    lathe(hull, [(130, 15.5), (131, 16.2), (132.4, 16.2), (132.8, 15), (132.8, 0)], look(foot[:3, 3], UP, (0, 0, 1)), 28, codes=[BRONZE, BLACK, BRONZE, MACHINERY], wear=[0, 0.6, 0.6, 0.6, 0], cap=(False, False))

    # Mount: turns about the upright axis and holds the ball between two arms
    mount = model.part("cannon_mount")
    at = move(*CANNON)
    lathe(mount, [(-17.0, 14.8), (-16.4, 15.6), (-14.6, 15.6), (-13.6, 14.0), (-13.2, 9), (-13.6, 0)], at @ look((0, 0, 0), UP, (0, 0, 1)), 28, codes=[BLACK, BRONZE, BLACK, BLACK, MACHINERY], wear=[0.4, 0.6, 0.6, 0.6, 0, 0], cap=(True, False))
    for s in (1, -1):
        arm = Body([[(s * (x + dx), y, z) for dx, z in ((t, w), (t, -w), (-t, -w), (-t, w))] for x, y, t, w in ((11.5, -16, 3.0, 8.5), (16.0, -11.5, 2.6, 8.8), (18.2, -5, 2.3, 7.5), (18.4, 4, 2.1, 5.6), (16.8, 13, 1.4, 3.4), (13.6, 21, 0.3, 0.6))], at)
        arm.core(mount, 0, BLACK)
        for i in range(4):
            f = arm.face(i, 0 if s > 0 else 0, UP)
            size = np.max(f.outline, 0) - np.min(f.outline, 0)
            lump(mount, f, 0, 0, (size[0] - 0.8, size[1] - 1.4), 0.4, BLACK if i % 2 else BRONZE, 0.2, tone(rng, 0.55))
        arm.band(mount, [("up", i, k) for i in range(5) for k in (0, 1)], 0.5, 0.25, rng=rng)
        axle = at @ look((s * 19.2, 0, 0), (s, 0, 0), UP)
        lathe(mount, [(0, 5.2), (1.8, 5.2), (2.4, 4.6), (2.4, 3.6), (1.8, 3.4), (1.8, 2.4), (2.8, 2.0), (2.8, 0)], axle, 18, codes=[BLACK, BRONZE, BLACK, BLACK, STRIP, BRONZE, BRONZE], wear=[0, 0.6, 0.6, 0.6, 0, 0, 0.6, 0], emit=[0, 0, 0, 0, 0.8, 0.8, 0, 0], cap=(False, False))
    model.pivot("cannon_mount", CANNON)

    # The gun itself: an armoured ball that is all eye
    gun = model.part("cannon")
    axis = at @ look((0, 0, 0), (0, 0, 1))
    lathe(gun, [(-15.6, 3.0), (-13.4, 8.4), (-8.6, 13.2), (-2, 15.4), (5, 15.0), (9, 13.6)], axis, 24, MACHINERY, tone=0.4, cap=(True, False))
    rows = ((-15.8, 4.0, -12.6, 10.2), (-12.2, 10.7, -6.4, 14.8), (-5.8, 15.1, 1.4, 16.2), (2.0, 16.2, 9.2, 14.6))
    for i, (z0, r0, z1, r1) in enumerate(rows):
        n = 12
        for k in range(n):
            t0, t1 = (2 * math.pi * (k + d) / n for d in (0.02, 0.98))
            ps = [(axis @ np.array([math.cos(t) * r, math.sin(t) * r, z, 1]))[:3] for t, r, z in ((t0, r0, z0), (t1, r0, z0), (t1, r1, z1), (t0, r1, z1))]
            f = Face(ps, sum(ps) / 4 - CANNON)
            if abs(math.cos((t0 + t1) / 2)) > 0.9 and i in (1, 2):
                continue
            plate(gun, f, f.outline, [(0.05, -0.7, 0), (0.05, 0.3, 0.7), (0.35, 0.65, 1)], BRONZE if (k % 3 == 0 and i == 2) else BLACK, tone=tone(rng))
            if i == 2 and k % 3 == 1:
                slit(gun, f, 0, 0, 4.6, 0.8, high=0.25, frame=0.4, over=0.65)
    # Barrel of the lens: rings that step inwards, white fire at the bottom
    lathe(gun, [(9, 14.6), (9.4, 15.6), (12.4, 15.8), (13.0, 15.0), (13.4, 15.6), (17.2, 16.0), (18.2, 15.4), (18.6, 14.2), (18.2, 13.4), (15.0, 13.0), (14.4, 12.2), (11.5, 11.8)], axis, 32,
          codes=[BLACK, BRONZE, BLACK, BLACK, BLACK, BRONZE, BRONZE, BLACK, BLACK, HOT, RUBBER], wear=[0, 0.6, 0.5, 0.3, 0.3, 0.6, 0.6, 0.6, 0.5, 0, 0.6, 0], cap=(False, False))  # fmt: skip
    lathe(gun, [(11.4, 12.0), (13.0, 10.5), (14.6, 7.5), (15.6, 3.8), (15.9, 0)], axis, 32, codes=[ENGINE] * 4, emit=[0.25, 0.35, 0.55, 0.85, 1.0], cap=(False, False))
    for k in range(6):  # prongs around the muzzle
        t = 2 * math.pi * (k + 0.5) / 6
        c, s = math.cos(t), math.sin(t)
        frame = axis @ matrix(vec(c * 15.4, s * 15.4, 0), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1))
        horn = Body([[(-2.0, -0.6, 10), (2.0, -0.6, 10), (1.2, -0.6, 22), (-1.2, -0.6, 22)], [(-1.4, 1.6, 11), (1.4, 1.6, 11), (0.5, 0.4, 21.4), (-0.5, 0.4, 21.4)]], frame)
        horn.core(gun, 0, BLACK)
        lump(gun, horn.end(True, axis[:3, 2]), 0, 0, (8.4, 1.3), 0.4, BRONZE, 0.15, 0.6)
    model.pivot("cannon", CANNON)

    # Iris: six blades over six windows. A twelfth of a turn opens them.
    iris = model.part("cannon_iris")
    lathe(iris, [(16.2, 3.2), (17.2, 2.8), (17.8, 1.6), (17.8, 0)], axis, 12, codes=[BRONZE, BLACK, BRONZE], wear=[0.6, 0.6, 0.6, 0], cap=(False, False))
    for k in range(6):
        t = 60 * k
        ps = [(math.radians(t + d), r) for d, r in ((-15, 2.4), (-15.5, 8), (-15.5, 13.0), (0, 13.2), (15.5, 13.0), (15.5, 8), (15, 2.4))]
        f = Face([(axis @ np.array([math.cos(q) * r, math.sin(q) * r, 16.4, 1]))[:3] for q, r in ps], (0, 0, 1), UP)
        plate(iris, f, f.outline, [(0, -0.5, 0), (0, 0.4, 0.7), (0.3, 0.7, 1)], BLACK if k % 2 else BRONZE, tone=tone(rng))
        # Fixed blades of the barrel fill the other six sectors
        ps = [(math.radians(t + 30 + d), r) for d, r in ((-15, 2.4), (-15.5, 8), (-15.5, 13.0), (0, 13.2), (15.5, 13.0), (15.5, 8), (15, 2.4))]
        f = Face([(axis @ np.array([math.cos(q) * r, math.sin(q) * r, 15.9, 1]))[:3] for q, r in ps], (0, 0, 1), UP)
        plate(gun, f, f.outline, [(0, -0.5, 0), (0, 0.1, 0.5), (0.25, 0.3, 0.8)], BLACK, tone=tone(rng))
    model.pivot("cannon_iris", CANNON)
    model.point("muzzle_cannon", CANNON + (0, 0, 22), (0, 0, 1), 12)
    model.point("light_cannon", CANNON + (0, 0, 26), (0, 0, 1), 200)
    model.point("smoke_cannon", CANNON + (0, 14, 0), UP, 6)


def main():
    walls()
    floors()
    mouth()
    facade()
    sill()
    corners()
    outside()
    decks()
    bottom()
    bridge()
    reactor()
    cannon()
    # Modules were built in the middle; bring the first of each kind to its place.
    for name, m in HOME.items():
        geo = model.parts[name]
        geo.v = [m[:3, :3] @ p + m[:3, 3] for p in geo.v]
        if name in model.pivots:
            model.pivots[name] = m[:3, :3] @ model.pivots[name] + m[:3, 3]
    for i, z in enumerate(REACTORS):
        model.point(f"light_reactor_{i + 1}", (0, 22, z), UP, 150)
        model.point(f"smoke_reactor_{i + 1}", (0, 40, z), UP, 6)
    for i, (x, z) in enumerate(((160, -378.5), (160, 121.5), (-160, -46.5), (-160, 378.5))):
        model.point(f"beacon_{i + 1}", (x, 121, z), UP, 2)
    model.point("mouth_front", (0, 50, -450), (0, 0, -1), 60)
    model.point("mouth_rear", (0, 50, 450), (0, 0, 1), 60)
    model.pivot("hull", (0, 0, 0))
    drawn = 0
    for name, geo in model.parts.items():
        n = 1 + sum(1 for source, _ in model.copies.values() if source == name)
        drawn += n * geo.triangles()
        print(f"    {name:<16}{geo.triangles():>7} x {n:<3}{n * geo.triangles():>8}")
    print(f"    drawn {drawn}, parts {len(model.parts)}, copies {len(model.copies)}")
    model.finish(ao_distance=26, ao_samples=int(os.environ.get("AO", 64)))


main()
