"""Builds the Revenant, the boss of chapter 6, and the decoy that throws his picture.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_revenant.py [-- name ...]

Ronan Vale flew the finest interceptor of the old fleet. It has been shot down so often that only
the nose, the cockpit and the right wing are still his. The left wing comes from a rescue boat, the
engine from a freighter, the claw from a salvage tug, and sinew keeps all of it in place. So the
right side is slim and proud, the left one broad and hanging, and no part fits the next.

Zones sit where src/gameplay/enemies/Revenant.ts has them. The parts `patch_*` are the scrap that
he welds on at a wreck: hidden until the part below them has been lost once.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shipkit  # noqa: E402
from alienkit import Sweep, core  # noqa: E402
from fighterkit import cannon  # noqa: E402
from finekit import DICE, dress  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, DECAL_LIGHT, FOIL, HEART, HIDDEN, HORN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL, SINEW, STRIP,
    Curve, Foil, Geo, Loft, Model, Plane, Surface, Tube, bolt, box, lathe, light_strip, look, matrix, move, pipe, plate, port, prism, rotate, seam, skin, slab, unit, vec, vent,
)  # fmt: skip
from wreckkit import (  # noqa: E402
    armour, bed, creep, foil_body, foil_plate, foil_rib, foil_spar, girder, guts, hole, hose, lashing, nozzle, patch, rag, ram, rivets, run, shade, sheet, sinew, soul, strap, stump, tatter, tear,
    trailing, vein,
)  # fmt: skip

UP = (0, 1, 0)


def decal(geo, surface, a, b, width, height, cell, code=DECAL_LIGHT, turn=0.0, lift=0.004, trim=(0, 0, 1, 1)):
    """Lettering in small steps: it has to follow every bend of the plate below it."""
    steps = tuple(max(1, round(x / 0.16)) for x in (width, height))
    shipkit.decal(geo, surface, a, b, width, height, cell, code, turn, lift + 0.008, steps, trim=trim)


# --- fuselage -------------------------------------------------------------------------------

# Feature lines from the top to the keel: deck edge, shoulder, upper side, chine, lower side, keel.
BODY = Loft(
    [
        (15.2, [(0.05, -0.10), (0.10, -0.14), (0.15, -0.20), (0.20, -0.26), (0.14, -0.34), (0.05, -0.38)]),
        (13.4, [(0.18, 0.20), (0.40, 0.10), (0.60, -0.06), (0.86, -0.26), (0.58, -0.54), (0.24, -0.68)]),
        (10.6, [(0.32, 0.72), (0.76, 0.52), (1.06, 0.14), (1.50, -0.24), (1.04, -0.84), (0.48, -1.08)]),
        (7.4, [(0.48, 1.18), (1.12, 0.88), (1.50, 0.32), (2.08, -0.22), (1.50, -1.16), (0.76, -1.48)]),
        (3.6, [(0.68, 1.62), (1.58, 1.22), (1.96, 0.46), (2.62, -0.16), (2.00, -1.44), (1.06, -1.84)]),
        (0.0, [(0.84, 2.00), (1.84, 1.52), (2.22, 0.60), (2.84, -0.10), (2.24, -1.50), (1.20, -1.94)]),
        (-3.6, [(0.84, 2.10), (1.78, 1.60), (2.18, 0.66), (2.58, 0.00), (2.08, -1.34), (1.10, -1.74)]),
        (-6.8, [(0.76, 1.98), (1.54, 1.52), (1.92, 0.70), (2.12, 0.10), (1.74, -0.98), (0.96, -1.28)]),
        (-9.4, [(0.66, 1.84), (1.34, 1.42), (1.62, 0.76), (1.72, 0.20), (1.44, -0.58), (0.78, -0.84)]),
    ],
    bulge=[0.05, 0.05, 0.0, 0.0, 0.0, 0.0, 0.03],
)
SLANT = [0.0, 0.12, 0.34, 0.72, 0.26, 0.0]
CUTS = [(14.7, -0.3), (12.5, -0.8), (10.2, -0.9), (8.7, -0.9), (5.9, -1.0), (3.5, -1.0), (1.0, -1.0), (-1.5, -0.8), (-3.8, -0.6), (-6.2, -0.4), (-9.2, 0.0)]


def fuselage(hull, rng):
    seams = [seam(z, SLANT, k) for z, k in CUTS]

    def pick(bay, facet):
        """0 to 4 run down the right side, 5 is the belly, 6 to 10 come up the left, 11 is the back."""
        right = facet < 5
        k = facet if right else 10 - facet
        if facet == 11:
            if bay in (3, 4):  # under the canopy
                return {"code": RUBBER, "height": 0.03}
            return {"code": PRIMARY if bay > 5 else RUBBER, "height": 0.07}
        if bay == 0:
            return {"code": BARE, "height": 0.04, "tone": 0.3}
        if facet == 5:
            return None if bay in (4, 5) else SECONDARY
        if k == 4:
            if (bay, right) in ((2, False), (7, True), (6, False)):
                return None
            return {"code": SECONDARY, "tear": {2: (3, 0.35, 0)} if (bay, right) == (5, False) else None}
        if k == 3:
            return (PRIMARY, SECONDARY, PRIMARY, BARE)[(bay + right) % 4]
        # Upper sides: his own white on the right, holes and strange plates on the left
        if right:
            if (bay, k) == (6, 1):
                return None
            if (bay, k) in ((5, 1),):
                return {"code": PRIMARY, "tear": {2: (4, 0.5, 0)}, "curl": 0.10}
            return {"code": ACCENT if bay == 2 and k == 1 else PRIMARY, "tone": shade(rng, 0.6, 0.15)}
        if (bay, k) in ((3, 1), (3, 2), (7, 0), (7, 1)):
            return None
        if (bay, k) in ((2, 1), (6, 1)):
            return {"code": PRIMARY, "tear": {2: (4, 0.7, 0)}, "curl": 0.16, "tone": 0.4}
        if (bay, k) in ((5, 0), (8, 1)):
            return {"code": ACCENT, "tone": 0.35}
        if (bay, k) in ((4, 1), (8, 2)):
            return {"code": SECONDARY, "height": 0.10}
        return {"code": PRIMARY, "tone": shade(rng, 0.35, 0.2)}

    armour(hull, BODY, seams, range(12), pick, rng, inset=0.26, height=0.07, da=2.2, frame=(0.16, 0.15))

    # The nose: a gold tip that has been bent and hammered straight again, with a steel band
    lathe(hull, [(-0.7, 0.30), (-0.5, 0.33), (0.0, 0.26), (1.2, 0.11), (2.0, 0.0)], look((0.0, -0.22, 14.4), (0.035, -0.03, 1)), 12, codes=[BARE, FOIL, FOIL, FOIL], wear=[1, 1, 0.4, 0.4, 0.4], cap=(True, False))
    strap(hull, BODY, 13.3, 0.24, -0.6, 11.4, 0.10, db=0.5)
    patch(hull, BODY, 11.4, 8.6, 0.95, 1.7, 14, HOT, rng, 0.11, da=0.6)
    patch(hull, BODY, 9.4, 1.9, 0.8, 1.3, -11, BARE, rng, 0.11, da=0.6)
    patch(hull, BODY, 4.8, 8.5, 1.3, 2.1, 9, ACCENT, rng, 0.14, da=0.7)
    patch(hull, BODY, -5.0, 0.6, 1.1, 1.9, -16, SECONDARY, rng, 0.14, da=0.7)
    patch(hull, BODY, -8.0, 9.6, 1.2, 1.7, 12, FOIL, rng, 0.13, da=0.7)
    patch(hull, BODY, 7.0, 4.4, 1.0, 2.2, 6, HOT, rng, 0.12, da=0.7)

    # Light behind the open frames of the left cheek, and in the wound at the shoulder
    for z0, z1, b0, b1 in ((8.0, 5.6, 8.15, 9.85), (-1.7, -4.2, 9.1, 10.9)):
        bed(hull, BODY, [(z0, b0), (z0 + 0.5, b1), (z1, b1), (z1 - 0.3, b0)], 0.22, 0.9)

    # Lettering of a man who was proud of it: his number, his name, his score
    for facet, turn in ((1.5, 90), (9.5, -90)):
        decal(hull, BODY, 11.55, facet, 0.9, 0.55, "01", DECAL_DARK, turn=turn, lift=0.10)
    decal(hull, BODY, 4.7, 1.5, 1.7, 0.85, "notes_a", DECAL_DARK, turn=90, lift=0.095)
    decal(hull, BODY, 7.4, 1.5, 0.62, 0.62, "emblem", DECAL_ACCENT, turn=90, lift=0.095, trim=(0.25, 0, 0.75, 1))
    for i in range(4):  # his score, four rows of it
        decal(hull, BODY, 2.3, 1.18 + i * 0.21, 1.9, 0.22, "dashes", DECAL_ACCENT if i else DECAL_DARK, turn=90, lift=0.095)
    decal(hull, BODY, 0.0, 4.5, 1.2, 0.5, "danger", DECAL_LIGHT, turn=90, lift=0.095)
    vent(hull, BODY.frame(-7.6, 0.5, 0.08), 1.7, 0.42, 9, SECONDARY, SECONDARY)
    port(hull, BODY.frame(9.4, 4.4, 0.06), 0.17, BARE, inner=MACHINERY, sides=12)

    grown_over(hull)

    # Neon of the old days: one tube of the right side still burns, its partner is dark and hangs out
    light_strip(hull, BODY, 9.9, 6.7, 1.80, 1.88, height=0.10, frame=0.02, da=0.8, emit=0.8)
    pipe(hull, [BODY.points(np.array([z]), np.array([9.15]))[0] + (dx, dy, 0) for z, dx, dy in ((10.0, 0, 0.08), (9.2, -0.03, 0.10), (8.4, -0.35, 0.3), (7.7, -0.62, 0.1))], 0.05, 6, RUBBER)


CANOPY = Loft(
    [
        (9.7, [(0.05, 0.88), (0.13, 0.84), (0.22, 0.78), (0.26, 0.70)]),
        (8.6, [(0.22, 1.42), (0.46, 1.28), (0.60, 1.06), (0.64, 0.84)]),
        (7.0, [(0.34, 2.06), (0.70, 1.82), (0.86, 1.44), (0.90, 1.02)]),
        (5.2, [(0.38, 2.46), (0.78, 2.20), (0.96, 1.76), (1.00, 1.26)]),
        (3.4, [(0.35, 2.50), (0.72, 2.26), (0.90, 1.86), (0.96, 1.40)]),
        (2.6, [(0.32, 2.44), (0.66, 2.20), (0.84, 1.84), (0.90, 1.44)]),
    ],
    bulge=[0.09, 0.09, 0.05, 0.0, 0.09],
)


def grown_over(hull):
    """A hundred years on the plates: shots that nobody mended, cables that were laid on the outside, covers
    of other ships, and the violet that crawls out of every wound and holds on."""
    for z, b, r in ((6.3, 2.35, 0.060), (5.55, 2.22, 0.075), (4.9, 2.10, 0.060), (4.15, 1.94, 0.085), (3.45, 1.80, 0.060), (9.6, 8.6, 0.070), (8.95, 8.35, 0.055), (-2.6, 1.6, 0.080)):
        hole(hull, BODY, z, b, r, 0.075)
    run(hull, BODY, [(5.0, 7.62), (2.0, 7.55), (-0.4, 7.6), (-2.0, 7.52), (-5.6, 7.5)], 0.034, 0.08, count=3, clips=0.95)
    run(hull, BODY, [(12.0, 9.75), (10.4, 9.72), (8.8, 9.92)], 0.022, 0.08, count=2, clips=0.6)
    run(hull, BODY, [(-3.9, 3.5), (-6.0, 3.45), (-9.0, 3.4)], 0.036, 0.08, count=2, clips=0.8)
    for z, b, wide, long, kinds, turn in ((0.4, 2.5, 0.55, 0.7, ("hatch",), 0), (-5.1, 1.5, 0.5, 0.9, ("vent",), 0), (-0.2, 10.4, 0.55, 0.8, ("ducts",), 0), (7.1, 2.55, 0.42, 0.6, ("ribs",), 1), (1.6, 8.5, 0.6, 0.7, ("terrace",), 0), (3.2, 5.45, 0.6, 0.9, ("hatch",), 0),
                                          (-4.8, 5.5, 0.6, 0.9, ("ports",), 0), (11.9, 2.5, 0.3, 0.45, ("hatch",), 0)):  # fmt: skip
        dress(hull, BODY, z, b, wide, long, 0.10, 0.075, (SECONDARY, PRIMARY), kinds=kinds, turn=turn)
    # Air data probes at the nose, one of them bent
    for b, lean in ((2.5, 0.04), (9.5, -0.35)):
        m = BODY.frame(12.9, b, 0.05)
        foot, n, ahead = m[:3, 3], m[:3, 1], m[:3, 2]
        box(hull, (0.05, 0.10, 0.16), m @ move(0, 0.04, 0), 0.012, BARE)
        pipe(hull, [foot + n * 0.10 - ahead * 0.05, foot + n * 0.11 + ahead * 0.10, foot + n * (0.11 + lean * 0.4) + ahead * 0.38, foot + n * (0.11 + lean) + ahead * 0.62], 0.013, 8, BARE)
    # The violet
    for z, b, turn, long, r in ((7.6, 8.2, 25, 1.7, 0.055), (-1.6, 9.2, 40, 1.9, 0.06), (-4.1, 9.4, 170, 2.2, 0.065), (-8.6, 9.6, 15, 2.6, 0.075), (-8.7, 2.4, -20, 2.2, 0.07)):
        creep(hull, BODY, z, b, turn, long, r, 1, 0.8, 0.075)


class Round(Surface):
    """A loft without its creases: a smooth curve through the corners of every section."""

    eps = (2e-3, 1e-2)

    def __init__(self, loft):
        self.loft, self.k, self.z0, self.z1 = loft, loft.k, loft.z0, loft.z1

    def points(self, a, b):
        section = self.loft.curve(a).reshape(len(a), self.k, 2)
        i = np.floor(b).astype(int)
        t = (b - i)[:, None]
        p0, p1, p2, p3 = (section[np.arange(len(a)), (i + d) % self.k] for d in (-1, 0, 1, 2))
        xy = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))
        return np.stack([xy[:, 0], xy[:, 1], a], -1)


def canopy(model, hull):
    """Gold frame, cracked panes, and nobody behind them but the light."""
    frame, glass = model.part("canopy"), model.glass_part("canopy")
    dome = Round(CANOPY)
    skin(glass, dome, 0.0, 22, 0, z=(2.75, 9.5), sub=5)

    def hoop(z0, z1, height, code, lean, reach=2.9):
        up = [(z0 + lean * abs(t) ** 1.6, -0.5 + t * (reach + 0.5)) for t in np.linspace(-1, 1, 25)]
        down = [(z1 + lean * abs(t) ** 1.6, -0.5 + t * (reach + 0.5)) for t in np.linspace(1, -1, 25)]
        plate(frame, dome, up + down, [(0, -0.05, 0), (0, height - 0.02, 0.8), (0.02, height, 1)], code, db=0.3, tone=0.55)
        rivets(frame, dome, [((a + c) / 2, b) for (a, b), (c, _) in zip(up[1:-1:2], down[::-1][1:-1:2])], 0.17, height, 0.013)
        rail = np.array(up[::2])  # rubber seal on the inside
        p, n = dome.at(rail[:, 0] - abs(z0 - z1) / 2, rail[:, 1])
        pipe(frame, p - n * 0.03, 0.028, 8, RUBBER)

    hoop(7.75, 7.55, 0.06, FOIL, -0.6)
    hoop(5.4, 5.22, 0.055, FOIL, 0.1)
    hoop(3.1, 2.7, 0.10, PRIMARY, 0.0)
    for s in (0, 1):  # sills with their latches, and the bow of the windscreen
        side = Geo()
        plate(side, dome, [(9.6, 2.35), (7.4, 2.55), (2.7, 2.55), (2.7, 3.0), (9.6, 3.0)], [(0, -0.05, 0), (0, 0.05, 0.8), (0.02, 0.07, 1)], FOIL, da=0.3, tone=0.45)
        rivets(side, dome, [(9.2, 2.66), (7.4, 2.76), (3.3, 2.76)], 0.19, 0.07, 0.014)
        for z in (3.9, 5.9):
            m = dome.frame(z, 2.75, 0.07)
            box(side, (0.10, 0.05, 0.26), m @ move(0, 0.02, 0), 0.012, SECONDARY)
            pipe(side, [(m @ np.array([*q, 1]))[:3] for q in ((0, 0.03, -0.10), (0, 0.10, -0.08), (0, 0.10, 0.08), (0, 0.03, 0.10))], 0.014, 8, BARE)
        frame.add(side.mirrored() if s else side)
    plate(frame, dome, [(9.6, 6.86), (5.4, 6.94), (5.4, 7.06), (9.6, 7.14)], [(0, -0.04, 0), (0, 0.03, 0.8), (0.012, 0.045, 1)], FOIL, da=0.3, tone=0.6)


def skull(geo, light, m, r):
    """What is left of Ronan Vale's face. `m` looks where he looks; the light burns in his eyes."""
    around, along = 30, 22
    marks = (((0.34, 0.06, 0.94), 0.030, -0.42), ((-0.34, 0.06, 0.94), 0.030, -0.42), ((0, -0.24, 0.97), 0.010, -0.22), ((0.30, 0.26, 0.92), 0.020, 0.06), ((-0.30, 0.26, 0.92), 0.020, 0.06), ((0.58, -0.22, 0.78), 0.030, 0.08),
             ((-0.58, -0.22, 0.78), 0.030, 0.08), ((0.80, 0.05, 0.60), 0.050, -0.10), ((-0.80, 0.05, 0.60), 0.050, -0.10), ((0, -0.48, 0.88), 0.030, 0.10))  # fmt: skip
    isle, rings = Geo.new_isle(), []
    for i in range(along + 1):
        a = math.pi * i / along
        ring = []
        for k in range(around):
            t = 2 * math.pi * k / around
            d = vec(math.sin(a) * math.cos(t), math.cos(a), math.sin(a) * math.sin(t))
            size = 1 + sum(high * math.exp(-float(np.sum((d - unit(vec(*at))) ** 2)) / wide) for at, wide, high in marks)
            low = np.clip(-d[1] - 0.25, 0, 1)
            p = d * size * vec(0.76 * (1 - 0.55 * low), 0.94, 1.0 - 0.35 * low * (d[2] < 0)) * r
            ring.append((m @ np.append(p, 1))[:3])
        rings.append(geo.verts(ring))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, HORN, isle, 0.9)
    # Jaw, which hangs open a little, and teeth
    bow = [vec(x, y, z) * r for x, y, z in ((0.60, -0.28, 0.10), (0.56, -0.72, 0.32), (0.30, -1.02, 0.80), (0, -1.06, 0.92), (-0.30, -1.02, 0.80), (-0.56, -0.72, 0.32), (-0.60, -0.28, 0.10))]
    core(geo, Sweep([((m @ np.append(p, 1))[:3], r * w, r * w * 0.6) for p, w in zip(bow, (0.10, 0.12, 0.13, 0.14, 0.13, 0.12, 0.10))], up=m[:3, 1], keel=1.0), 9, 18, 1.0, HORN)
    for k in range(9):
        t = (k - 4) * 0.19
        for y, high in ((-0.63, 0.16), (-0.90, 0.13)):
            slab(geo, (r * 0.085, r * high, r * 0.07), m @ matrix(vec(math.sin(t) * 0.40, y, 0.50 + math.cos(t) * 0.38) * r, vec(math.cos(t), 0, -math.sin(t)), vec(0, 1, 0), vec(math.sin(t), 0, math.cos(t))), HORN, 1.0)
    for x in (0.27, -0.27):
        soul(light, m @ move(x * r, 0.05 * r, 0.66 * r), 0.13 * r, 12, 1.0, code=STRIP)


def cockpit(model, hull):
    """Behind the glass: a seat, dead instruments, and the pilot, who has never left. The light sits
    between his ribs and moves his hands."""
    pale = model.part("soul")
    box(hull, (1.7, 0.16, 5.0), move(0, 1.12, 5.3), 0.03, RUBBER)
    # Seat: rails, a bucket, worn cushions, a head rest with ears, the handles that nobody pulled in time
    back = move(0, 1.66, 3.5) @ rotate("x", -14)
    box(hull, (0.80, 1.15, 0.10), back @ move(0, 0, -0.10), 0.03, SECONDARY)
    for x in (-0.36, 0.36):
        box(hull, (0.07, 1.25, 0.24), back @ move(x, 0, -0.02), 0.02, BARE)
        slab(hull, (0.05, 1.7, 0.06), back @ move(x * 0.7, 0.2, -0.20), BARE)
        box(hull, (0.09, 0.26, 0.34), move(0, 2.16, 3.36) @ rotate("x", -14) @ move(x * 0.72, 0, 0.08), 0.03, SECONDARY)
        pipe(hull, [(x * 0.55, 1.30, 4.22), (x * 0.55, 1.38, 4.30), (x * 0.30, 1.40, 4.32), (x * 0.25, 1.30, 4.24)], 0.018, 8, ACCENT, smooth=1)
    for y, high in ((-0.36, 0.30), (-0.02, 0.34), (0.32, 0.30)):
        box(hull, (0.56, high, 0.13), back @ move(0, y, 0.02), 0.05, RUBBER)
    box(hull, (0.62, 0.13, 0.62), move(0, 1.27, 3.98), 0.05, RUBBER)
    box(hull, (0.42, 0.26, 0.14), move(0, 2.16, 3.32) @ rotate("x", -14), 0.05, RUBBER)
    # The pilot: suit, belts, bare ribs, a helmet too large for what is in it
    flesh = lambda path, sizes, steps: core(hull, Sweep([(p, w, h) for p, (w, h) in zip(path, sizes)], up=(0, 0.3, 1), keel=1.0), 11, steps * 2 // 3, 1.0, RUBBER)  # noqa: E731
    flesh([(0, 1.30, 4.02), (0, 1.40, 3.90), (0, 1.56, 3.80), (0, 1.80, 3.80), (0, 1.90, 3.84)], [(0.22, 0.15), (0.22, 0.15), (0.24, 0.10), (0.27, 0.10), (0.10, 0.08)], 14)
    for x in (1, -1):
        flesh([(x * 0.12, 1.34, 4.02), (x * 0.20, 1.42, 4.46), (x * 0.24, 1.46, 4.86), (x * 0.23, 1.34, 5.16), (x * 0.21, 1.22, 5.52)], [(0.12, 0.11), (0.115, 0.10), (0.10, 0.09), (0.085, 0.08), (0.07, 0.07)], 16)
        flesh([(x * 0.18, 1.84, 3.84), (x * 0.30, 1.78, 3.92), (x * 0.42, 1.58, 4.22), (x * 0.47, 1.45, 4.50), (x * 0.45, 1.43, 4.66)], [(0.09, 0.09), (0.11, 0.10), (0.085, 0.08), (0.08, 0.075), (0.095, 0.09)], 16)
        for dx in (0.025, -0.025):  # the sleeve ends in rags, the bones go on
            core(hull, Sweep([((x * 0.45 + dx, 1.43, 4.60), 0.022, 0.022), ((x * 0.40 + dx, 1.42, 5.0), 0.015, 0.015), ((x * 0.33 + dx * 0.8, 1.42, 5.36), 0.022, 0.018)], keel=1.0), 7, 7, 1.0, HORN)
        for k in range(4):
            root = vec(x * 0.32 + (k - 1.5) * 0.026, 1.43, 5.40)
            core(hull, Sweep([(root, 0.013, 0.012), (root + (0, 0.03, 0.09), 0.011, 0.010), (root + (0, 0.0, 0.15), 0.009, 0.009), (root + (0, -0.05, 0.15), 0.005, 0.005)], keel=1.0), 6, 7, 1.0, HORN)
        lathe(hull, [(0, 0.075), (0.02, 0.085), (0.05, 0.085), (0.07, 0.06), (0.10, 0.03), (0.24, 0.028), (0.25, 0.042), (0.36, 0.048), (0.38, 0.03)], look((x * 0.32, 1.18, 5.60), (0, 1, -0.18)), 14, codes=[SECONDARY, SECONDARY, SECONDARY, RUBBER, BARE, RUBBER, RUBBER, ACCENT], wear=[0, 1, 1, 0.5, 0.3, 1, 1, 1, 1])
        girder(hull, [(x * 0.15, 1.88, 3.92), (x * 0.14, 1.78, 4.05), (x * 0.09, 1.60, 4.07), (x * 0.03, 1.46, 4.08)], np.array([(0, 0.8, 0.6), (0, 0.3, 0.95), (0, 0, 1.0), (0, 0, 1)]), 0.055, 0.012, -0.02, ACCENT)
    lathe(hull, [(-0.02, 0.05), (0, 0.06), (0.03, 0.06), (0.04, 0.045)], look((0, 1.44, 4.09), (0, 0.1, 1)), 14, BARE, wear=[1, 1, 1, 1])
    for k in range(6):
        y, wide = 1.50 + 0.062 * k, 0.205 - 0.006 * (k - 2) ** 2
        for x in (1, -1):
            rib = Sweep([((x * 0.03, y + 0.02, 3.86), 0.014, 0.018), ((x * wide * 0.85, y + 0.02, 3.90), 0.014, 0.020), ((x * wide, y - 0.01, 4.00), 0.013, 0.020), ((x * wide * 0.62, y - 0.045, 4.09), 0.012, 0.018), ((x * (0.02 if k > 1 else 0.07), y - 0.05, 4.115), 0.010, 0.014)], keel=1.0)  # fmt: skip
            core(hull, rib, 7, 12, 1.0, HORN)
    core(hull, Sweep([((0, 1.50, 4.115), 0.018, 0.012), ((0, 1.62, 4.12), 0.022, 0.012), ((0, 1.76, 4.10), 0.030, 0.014)], up=(0, 0, 1), keel=1.0), 8, 7, 1.0, HORN)
    face = look((0.015, 2.10, 4.02), (0.10, -0.10, 1))
    skull(hull, pale, face, 0.155)
    head = face @ matrix(vec(0, 0.02, -0.03), vec(0, 0, 1), vec(0, 1, 0), vec(1, 0, 0))
    shell = Tube(lambda x: 0.215 * np.sqrt(np.clip(1 - (x / 0.205) ** 2, 0.02, 1)), head)
    plate(hull, shell, [(-0.17, 42), (0.17, 42), (0.19, 95), (0.19, 215), (0.12, 232), (-0.12, 232), (-0.19, 215), (-0.19, 95)], [(0, -0.022, 0.3), (0, -0.004, 1), (0.005, 0, 1), (0.02, 0.0, 0.2)], PRIMARY, da=0.045, db=12, tone=0.8)
    plate(hull, shell, [(-0.03, 40), (0.03, 40), (0.03, 225), (-0.03, 225)], [(0, -0.002, 0), (0, 0.004, 1), (0.003, 0.006, 0.6)], FOIL, db=12, tone=0.6)
    for x in (1, -1):
        lathe(hull, [(0, 0.075), (0.02, 0.08), (0.035, 0.07), (0.04, 0.05), (0.03, 0.045), (0.03, 0)], face @ matrix(vec(x * 0.165, -0.01, -0.02), vec(0, 0, 1), vec(0, 1, 0), vec(x, 0, 0)), 16, codes=[RUBBER, SECONDARY, SECONDARY, BARE, SECONDARY], wear=[0, 1, 1, 1, 0.4, 0])
    visor = Tube(lambda x: 0.232 * np.sqrt(np.clip(1 - (x / 0.225) ** 2, 0.02, 1)), head)  # pushed up, and half of it gone
    plate(model.glass_part("canopy"), visor, tear([(-0.17, 48), (0.10, 46), (0.17, 100), (-0.17, 104)], {0: (4, 0, 14)}, DICE), [(0, 0, 0), (0, 0.006, 0)], LENS, da=0.05, db=10)
    hose(hull, [(0.10, 1.74, 4.18), (0.20, 1.62, 4.24), (0.34, 1.44, 4.12), (0.44, 1.30, 3.86)], 0.024)
    lathe(hull, [(0, 0.05), (0.03, 0.075), (0.09, 0.065), (0.11, 0.03)], look((0.05, 1.76, 4.12), (0.3, 0.3, 1)), 14, RUBBER, wear=[0, 1, 1, 1])
    # The light: a burning heart in the cage of his ribs, and flames that run up from his shoulders
    soul(pale, look((0, 1.64, 3.99), (0, 1, 0.05), (0, 0, 1)), 0.178, 24, 1.0, (1.0, 0.66), 1.15)
    for k, (x, y, z, high, r) in enumerate(((0.20, 1.84, 3.84, 0.42, 0.075), (-0.22, 1.84, 3.82, 0.48, 0.08), (0.07, 1.90, 3.72, 0.60, 0.085), (-0.08, 1.92, 3.76, 0.56, 0.08), (0.32, 1.78, 3.92, 0.30, 0.06), (-0.34, 1.78, 3.94, 0.36, 0.065),
                                            (0.10, 2.22, 3.86, 0.30, 0.05), (-0.11, 2.20, 3.84, 0.34, 0.055), (0.0, 2.26, 3.80, 0.26, 0.05), (0.0, 1.70, 3.74, 0.50, 0.10))):  # fmt: skip
        ts = np.linspace(0, 1, 7)
        path = [vec(x * (1 - 0.3 * t) + 0.07 * math.sin(k * 2.1 + t * 6) * t, min(y + high * t, 2.44 - 0.02 * (k % 3)), z - 0.34 * t**1.5 - 0.10 * (y > 2) * t) for t in ts]
        core(pale, Sweep([(p, r * math.sin(0.5 + 2.6 * t) ** 0.8 + 0.002, r * 0.7 * math.sin(0.5 + 2.6 * t) ** 0.8 + 0.002) for p, t in zip(path, ts)], up=(0, 0, 1), keel=1.0), 10, 18, 1.0, HEART)
    for x in (0.4, -0.4):  # and down to the stick and the throttle
        arm = Sweep([((x, 1.60, 4.16), 0.055, 0.05), ((x * 1.14, 1.47, 4.66), 0.060, 0.055), ((x * 0.95, 1.46, 5.1), 0.045, 0.04), ((x * 0.8, 1.47, 5.5), 0.055, 0.05), ((x * 0.76, 1.50, 5.8), 0.01, 0.01)], keel=1.0)
        core(pale, arm, 10, 18, 1.0, HEART)
    # It has grown on through the dead wires of the panel and into the nose
    for k in range(9):
        x = (0.32 if k % 2 else -0.32) + 0.03 * (k - 4)
        ts = np.linspace(0, 1, 12)
        z = 5.45 + 3.2 * ts
        y = np.interp(z, [5.45, 6.0, 6.55, 7.3, 8.65], [1.46, 1.36, 1.66 if k % 3 else 1.30, 1.42, 1.16]) + 0.05 * np.sin(ts * 9 + k * 1.7)
        path = np.stack([x * (1.25 - 0.9 * ts) + 0.09 * np.sin(ts * 7 + k * 2.3), y, z], -1)
        core(pale, Sweep([(p, 0.014 * (1.1 - t), 0.012 * (1.1 - t)) for p, t in zip(path, ts)], keel=1.0), 6, 26, 1.0, STRIP)
    pale.emit = [e if e > 0 else 0.85 for e in pale.emit]
    # Side consoles: rows of switches, a broken screen, one lamp that still works
    for x in (1, -1):
        m = move(x * 0.60, 1.30, 5.0)
        box(hull, (0.26, 0.24, 2.7), m, 0.03, SECONDARY)
        face = Plane(m @ move(0, 0.12, 0))
        for z in np.linspace(-1.1, 1.0, 8):
            kind = int(DICE.integers(0, 4))
            if kind == 0:
                for i in range(6):
                    box(hull, (0.022, 0.035, 0.03), face.m @ move((i % 3 - 1) * 0.06, 0.02, z + (i // 3) * 0.09), 0.005, (BARE, ACCENT, PRIMARY)[int(DICE.integers(0, 3))])
            elif kind == 1:
                plate(hull, face, [(z - 0.08, -0.09), (z + 0.08, -0.09), (z + 0.08, 0.09), (z - 0.08, 0.09)], [(0, 0, 0), (0, 0.02, 0.8), (0.012, 0.025, 1), (0.022, 0.012, 0)], RUBBER, fill_code=STRIP if DICE.random() < 0.4 else LENS, emit=0.35)
            elif kind == 2:
                port(hull, face.m @ move(0, 0, z), 0.07, BARE, inner=LENS, depth=0.012, height=0.03, sides=18)
            else:
                for i in (-1, 1):
                    lathe(hull, [(0, 0.028), (0.035, 0.024), (0.04, 0.015)], face.m @ move(i * 0.06, 0, z) @ rotate("x", -90), 10, BARE, wear=[0, 1, 1])
    # Instrument panel: round gauges, a cracked screen, another that hangs on its wires; the hood over it
    board = matrix(vec(0, 1.50, 6.52), vec(-1, 0, 0), unit(vec(0, 0.34, -0.94)), unit(vec(0, 0.94, 0.34)))
    face = Plane(board)
    box(hull, (1.40, 0.08, 0.56), board @ move(0, -0.04, 0), 0.02, SECONDARY)
    for x, z, r in ((-0.50, 0.10, 0.085), (-0.31, 0.14, 0.07), (-0.50, -0.12, 0.07), (0.52, 0.10, 0.085), (0.55, -0.12, 0.06)):
        port(hull, board @ move(x, 0, z), r, BARE, inner=LENS, depth=0.012, height=0.035, sides=20)
        slab(hull, (0.008, 0.004, r * 0.8), board @ move(x, 0.030, z) @ rotate("y", float(DICE.uniform(0, 360))), PRIMARY, 1.0)
    for x, tilt in ((-0.05, 0), (0.28, 9)):
        m = board @ move(x, 0.02 if not tilt else 0.07, -0.02) @ rotate("z", tilt) @ rotate("x", tilt)
        plate(hull, Plane(m), [(-0.15, -0.13), (0.15, -0.13), (0.15, 0.13), (-0.15, 0.13)], [(0, -0.05, 0), (0, 0.02, 0.8), (0.012, 0.028, 1), (0.03, 0.016, 0)], RUBBER, fill_code=LENS if tilt else STRIP, emit=0.22)
        for k in range(7):  # splinters
            slab(hull, (0.004, 0.003, float(DICE.uniform(0.05, 0.16))), m @ move(float(DICE.uniform(-0.06, 0.06)), 0.018, float(DICE.uniform(-0.06, 0.06))) @ rotate("y", 50 * k + float(DICE.uniform(0, 30))), PRIMARY, 1.0)
    bow = Tube(0.74, matrix(vec(0, 1.10, 6.45), vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)))
    plate(hull, bow, [(-0.10, 32), (0.62, 40), (0.62, 140), (-0.10, 148)], [(0, -0.04, 0), (0, -0.01, 0.8), (0.012, 0.0, 1)], RUBBER, da=0.2, db=9)
    for k in range(9):  # wires that have come down from it
        x = float(DICE.uniform(-0.55, 0.55))
        low = float(DICE.uniform(0.10, 0.34))
        pipe(hull, [(x, 1.62, 6.50), (x + 0.02, 1.62 - low, 6.34), (x + float(DICE.uniform(-0.15, 0.15)), 1.60 - low * 1.15, 6.22), (x + float(DICE.uniform(-0.2, 0.2)), 1.36, 6.45)], 0.009, 8, (HOT, RUBBER, BARE)[k % 3], smooth=1)
    for x in (0.16, -0.16):  # posts of the sight
        slab(hull, (0.016, 0.24, 0.03), move(x, 1.94, 6.62) @ rotate("x", 20), BARE)
    model.pivot("soul", (0, 1.8, 4.4))


SPINE = Loft(
    [
        (3.0, [(0.30, 2.42), (0.58, 2.18), (0.74, 1.80), (0.80, 1.34)]),
        (1.4, [(0.32, 2.72), (0.68, 2.44), (0.86, 1.96), (0.92, 1.44)]),
        (-1.8, [(0.32, 2.86), (0.70, 2.56), (0.90, 2.06), (0.96, 1.56)]),
        (-5.6, [(0.28, 2.62), (0.62, 2.34), (0.84, 1.90), (0.90, 1.48)]),
        (-9.0, [(0.22, 2.24), (0.50, 2.02), (0.70, 1.72), (0.76, 1.40)]),
    ],
    bulge=[0.06, 0.05, 0.02, 0.0, 0.04],
)


def spine(hull, rng):
    seams = [seam(z, [0, 0.1, 0.3, 0.4], -1) for z in (2.8, 0.7, -1.5, -2.3, -4.7, -6.8, -8.9)]

    def pick(bay, facet):
        if bay == 2 or (bay, facet) in ((3, 6), (3, 5), (5, 6)):
            return None
        if facet == 7:
            return FOIL if bay in (0, 1) else ACCENT  # the gold line that every wingman knew
        if facet in (2, 3, 4):
            return SECONDARY
        return {"code": PRIMARY if facet < 2 or bay == 1 else (HOT, SECONDARY)[bay % 2], "tear": {0: (3, -0.4, 0)} if (bay, facet) == (4, 6) else None}

    armour(hull, SPINE, seams, (0, 1, 5, 6, 7), pick, rng, inset=0.20, height=0.06, da=1.2, frame=(0.11, 0.11))
    light_strip(hull, SPINE, 0.45, -1.35, 1.06, 1.16, height=0.09, frame=0.02, da=0.9, emit=0.9)
    # What used to be fuel lines in the open bay, and what took their place
    for i, z in enumerate((-1.62, -1.84, -2.06)):
        ring = [tuple(SPINE.points(np.array([z]), np.array([b]))[0] * (0.96, 0.98, 1)) for b in (-0.9, 0.0, 1.0, 2.0)]
        pipe(hull, ring, 0.05, 6, (HOT, RUBBER, HOT)[i])
    rope = sinew(hull, [(-0.62, 2.62, 0.9), (-0.92, 2.62, -0.8), (-0.80, 2.70, -2.4), (-1.02, 2.36, -4.2), (-0.80, 2.28, -6.4), (-0.95, 1.95, -8.2)], 0.13, rng)
    vein(hull, rope, 0.30, 0.05, 0.95, 0.07, 0.9, 16)


def shoulders(hull, rng):
    """Intakes on both sides, which carry the wings. The left one is crushed and boarded up."""
    for s in (1, -1):
        w, h = 0.98, 0.98
        ring = lambda x, y, kw, kh, w=w, h=h, s=s: [(s * x + p * w * kw, y + q * h * kh) for p, q in ((-0.62, 1), (0.62, 1), (1, 0.60), (1, -0.60), (0.62, -1), (-0.62, -1), (-1, -0.6), (-1, 0.6))]  # noqa: E731
        squeeze = 1.0 if s > 0 else 0.72
        block = Loft([(4.6, ring(3.05, 0.0, 0.94 * squeeze, 0.80 * squeeze)), (2.6, ring(3.05, 0.04, 1.02, 0.94)), (-0.6, ring(3.02, 0.10, 1.10, 1.02)), (-4.0, ring(2.80, 0.14, 1.04, 0.98)), (-6.6, ring(2.42, 0.18, 0.84, 0.82))], half=False, bulge=0.05)
        zs = [3.6, 1.2, -0.8, -2.6, -4.6, -6.4]

        def pick(bay, facet, s=s):
            if s > 0:
                if (bay, facet) == (3, 1):
                    return None
                return PRIMARY if facet in (7, 0, 1) else SECONDARY
            if (bay, facet) in ((1, 0), (2, 0), (2, 7), (4, 0)):
                return None
            return (SECONDARY, ACCENT, SECONDARY, PRIMARY)[(bay * 3 + facet) % 4] if facet in (7, 0, 1) else SECONDARY

        flat_armour(hull, block, zs, pick, rng)
        if s > 0:
            mouth(hull, block, 4.55)
            vent(hull, block.frame(0.2, 0.5, 0.09), 1.3, 0.8, 8, SECONDARY, BARE, height=0.05)
        else:
            # Boards over the crushed mouth
            face = Plane(matrix(vec(-3.05, 0.0, 4.4), vec(-1, 0, 0), vec(0, 0, 1), vec(0, 1, 0)))
            for b, wide, turn, code in ((-0.42, 0.62, 5, PRIMARY), (0.18, 0.55, -8, HOT), (0.62, 0.40, 3, SECONDARY)):
                patch(hull, face, 0.0, b, wide, 1.5, turn, code, rng, 0.12, rivets=2, root=-0.5)
            box(hull, (1.9, 0.18, 0.10), face.m @ move(0, 0.16, 0.05) @ rotate("y", 14), 0.02, BARE)
            soul(hull, face.m @ move(0.34, 0.02, 0.3) @ rotate("x", -90), 0.13, 10, 0.8, (0.4, 2.0), 0.3, STRIP)
        # Root of the wing: broken spars that only show once it is gone
        stump(hull, (s * 3.92, 0.0, -1.2), (s, 0.03, 0), UP, rng, (2.5, 0.55), 1.3, 4)


def flat_armour(geo, loft, zs, pick, rng, inset=0.20, height=0.07, gap=0.03):
    """`armour` for bodies whose section is not mirrored: straight cuts, one list of facets."""
    skin(geo, loft, -inset, len(zs) * 2, MACHINERY, z=(zs[-1], zs[0]))
    for bay, (z0, z1) in enumerate(zip(zs, zs[1:])):
        for facet in range(loft.k):
            code = pick(bay, facet)
            if code is None:
                guts(geo, loft, z0 - 0.05, z1 + 0.05, facet + 0.08, facet + 0.92, -inset * 0.98, -inset * 0.35, 2)
                for z in np.linspace(z0 - 0.05, z1 + 0.05, max(3, round((z0 - z1) / 0.55))):
                    bs = np.linspace(facet + 0.03, facet + 0.97, 3)
                    girder(geo, *loft.at(np.full(3, z), bs), 0.11, 0.12, inset * 0.5, SECONDARY)
                continue
            plate(geo, loft, [(z0, facet), (z0, facet + 1), (z1, facet + 1), (z1, facet)], sheet(height * float(rng.uniform(0.8, 1.3)), -inset * 1.05, 0.022, gap), code, da=1.3, db=0.5, tone=shade(rng))
            for z in (z0 - 0.10, z1 + 0.10):
                rivets(geo, loft, [(z, facet + 0.10), (z, facet + 0.90)], 0.24, height)


def mouth(geo, block, z):
    """Intake: a worn lip, a dark duct, the first stage of a compressor."""
    bs = np.arange(0, 8, 0.5)
    isle = Geo.new_isle()

    def ring(z, scale, wear=0.0):
        p = block.points(np.full(len(bs), min(z, block.z1)), bs)
        middle = p.mean(0)
        q = middle + (p - middle) * scale
        q[:, 2] = z + (q[:, 1] - 0.1) * 0.35  # raked: the upper lip reaches forward
        return geo.verts(q, wear)

    rows = [ring(3.5, 1.02), ring(z, 1.05, 0.6), ring(z + 0.2, 1.0, 1), ring(z + 0.16, 0.92, 1), ring(z - 0.6, 0.84), ring(1.8, 0.74)]
    for one, two, code in zip(rows, rows[1:], (SECONDARY, BARE, BARE, SECONDARY, RUBBER)):
        geo.strip(one, two, code, isle, 0.5)
    geo.face(rows[-1], MACHINERY, isle)
    geo.face(rows[0], HIDDEN, isle)
    for x in (-0.45, 0.0, 0.45):
        slab(geo, (0.05, 1.5, 1.0), move(3.05 + x, 0.0, 3.3), BARE)
    slab(geo, (1.7, 0.05, 0.8), move(3.05, 0.0, 3.2), BARE)


def tail(hull, rng):
    """Right fin: tall, white, with his stripe. Left fin: a stump that carries a strange rudder."""
    root, tip = vec(1.35, 2.1, 0), vec(3.05, 5.75, 0)
    span = tip - root
    up = unit(vec(-span[1], span[0], 0))
    fin = Foil([(root + (0, 0, -2.6), root + (0, 0, -8.4), 0.42), (root + span * 0.5 + (0, 0, -5.4), root + span * 0.5 + (0, 0, -9.6), 0.28), (tip + (0, 0, -8.4), tip + (0, 0, -10.9), 0.14)], up=up)
    foil_body(hull, fin, 0, 2, 6, scale=0.8)
    for side in (1, -1):
        for outline, code, torn in (
            ([(0.05, 0.02), (0.97, 0.02), (0.97, 0.16), (0.05, 0.16)], BARE, None), ([(1.03, 0.02), (1.96, 0.02), (1.96, 0.2), (1.03, 0.16)], BARE, None),
            ([(0.05, 0.18), (0.97, 0.18), (0.97, 0.72), (0.05, 0.72)], PRIMARY, None), ([(1.03, 0.18), (1.36, 0.19), (1.46, 0.72), (1.03, 0.72)], PRIMARY, None),
            ([(1.40, 0.20), (1.62, 0.21), (1.72, 0.72), (1.50, 0.72)], FOIL, None), ([(1.66, 0.21), (1.96, 0.22), (1.96, 0.72), (1.76, 0.72)], PRIMARY, None),
            ([(0.10, 0.75), (0.97, 0.75), (0.97, 0.98), (0.10, 0.98)], SECONDARY, None), ([(1.03, 0.75), (1.75, 0.75), (1.62, 0.98), (1.03, 0.98)], SECONDARY, {1: (4, 0, -0.10)}),
        ):  # fmt: skip
            foil_plate(hull, fin, side, outline, code, rng, 0.05, torn)
        decal(hull, fin.top if side > 0 else fin.bottom, 0.5, 0.45, 1.9, 0.95, "01", DECAL_DARK, turn=0, lift=0.075)
    a, b = fin.top.points(np.array([0.2, 1.9]), np.array([1.0, 1.0]))
    trail = Plane(matrix((a + b) / 2, unit(np.cross(unit(b - a), vec(0, 0, -1))), vec(0, 0, -1), unit(b - a)))
    long = float(np.linalg.norm(b - a))
    light_strip(hull, trail, -long / 2, long / 2, -0.05, 0.05, height=0.05, frame=0.012, emit=0.7)

    for y in (0.35, 0.62):  # drives of the rudder, and an aerial at the root
        p = fin.top.points(np.array([y * 2]), np.array([0.74]))[0]
        n = unit(np.cross(span, (0, 0, 1)))
        n = n * np.sign(n[0])
        ram(hull, p + n * 0.10 + (0, 0, 0.55), p + n * 0.07 + (0, 0, -0.35), 0.045, span, 0.55, HOT)
    for z, high in ((-1.9, 0.55), (-2.6, 0.38)):
        slab(hull, (0.022, high, 0.12), move(0.30, 2.86 + high / 2, z) @ rotate("x", -24), SECONDARY)
    # The stump of its twin, torn at half height
    twin = Foil([(root * (-1, 1, 1) + (0, 0, -2.6), root * (-1, 1, 1) + (0, 0, -8.4), 0.42), ((root + span * 0.5) * (-1, 1, 1) + (0, 0, -5.4), (root + span * 0.5) * (-1, 1, 1) + (0, 0, -9.6), 0.28)], up=up * (-1, 1, 1))
    foil_body(hull, twin, 0, 0.55, 3, scale=0.7)
    for b in (0.2, 0.5, 0.78):
        foil_spar(hull, twin, b, 0.4, 0.86 - 0.25 * abs(b - 0.45), 0.10)
    foil_rib(hull, twin, 0.62, 0.05, 0.9)
    for side in (1, -1):
        foil_plate(hull, twin, side, [(0.05, 0.02), (0.62, 0.02), (0.62, 0.70), (0.05, 0.70)], PRIMARY, rng, 0.05, {1: (7, -0.22, 0)}, tone=0.35)
        foil_plate(hull, twin, side, [(0.05, 0.73), (0.44, 0.73), (0.44, 0.97), (0.05, 0.97)], SECONDARY, rng, 0.05, {1: (3, -0.15, 0)})
    # A rudder from some shuttle, lashed on where the rest of the fin used to be
    foot, head = vec(-1.85, 3.0, -6.4), vec(-4.0, 4.55, -8.6)
    d = head - foot
    odd = Foil([(foot + (0, 0, 1.0), foot + (0, 0, -1.8), 0.30), (head + (0, 0, 0.5), head + (0, 0, -1.5), 0.2)], up=unit(vec(-d[1], d[0], 0)) * -1)
    foil_body(hull, odd, 0, 1, 2, SECONDARY)
    for side in (1, -1):
        foil_plate(hull, odd, side, [(0.08, 0.04), (0.5, 0.04), (0.5, 0.95), (0.08, 0.95)], ACCENT, rng, 0.05)
        foil_plate(hull, odd, side, [(0.54, 0.04), (0.96, 0.04), (0.90, 0.95), (0.54, 0.95)], SECONDARY, rng, 0.05, {1: (3, -0.1, 0)})
    rope = sinew(hull, [(-1.5, 2.3, -4.6), (-1.95, 3.15, -5.6), (-1.75, 3.35, -6.8), (-1.45, 2.5, -7.8)], 0.15, rng)
    vein(hull, rope, 0.28, emit=0.9)
    lashing(hull, look(foot + d * 0.10, d, (0, 0, 1)), 0.42, -0.4, 0.5, 4, 0.05, RUBBER, squash=(0.6, 1.9), rng=rng)
    tatter(hull, (-2.6, 3.5, -8.4), (-3.9, 4.4, -10.0), (-0.1, -0.12, -1), 4.6, rng, strips=5)


def socket(hull, rng):
    """End of the hull. With the engine gone this is a torn ring, ropes and a pale light."""
    m = look((0, 0.75, -9.3), (0, 0.02, -1))
    at = lambda x, y, z: (m @ np.array([x, y, z, 1]))[:3]  # noqa: E731
    lathe(hull, [(-0.4, 1.30), (0.02, 1.72), (0.10, 1.77), (0.22, 1.77), (0.26, 1.72), (0.30, 1.55), (0.28, 1.48), (0.1, 1.38), (0.06, 1.30), (-0.02, 1.26), (-0.1, 1.05), (-0.1, 0)], m, 36,
          codes=[SECONDARY, BARE, BARE, SECONDARY, BARE, RUBBER, RUBBER, BARE, MACHINERY, MACHINERY, MACHINERY], wear=[0, 0.8, 1, 1, 1, 1, 0.6, 0.4, 0.8, 0, 0, 0], cap=(False, False), squash=(1.0, 0.86))  # fmt: skip
    for k in range(24):  # screws of the coupling, half of them sheared off
        t = 2 * math.pi * k / 24
        if DICE.random() < 0.7:
            lathe(hull, [(0, 0.05), (0.05, 0.05), (0.06, 0.035)], m @ move(math.cos(t) * 1.63, math.sin(t) * 1.40, 0.27), 6, BARE, wear=[0.5, 1, 1])
    for k in range(17):  # skin of the neck, ripped outwards
        t = 2 * math.pi * (k + float(DICE.uniform(-0.3, 0.3))) / 17
        c, s = math.cos(t), math.sin(t)
        out = unit(vec(c, s, 0))
        rag(hull, m @ matrix(vec(c * 1.70, s * 1.46, 0.10), np.cross(out, (0, 0, 1)), out, vec(0, 0, 1)), float(DICE.uniform(0.3, 0.6)), float(DICE.uniform(0.35, 1.1)), float(DICE.uniform(-0.6, 0.5)), (SECONDARY, BARE, PRIMARY)[k % 3], shade(DICE), rows=5)
    for k in range(6):  # longerons
        t = 2 * math.pi * k / 6 + 0.3
        p, n = vec(math.cos(t) * 1.42, math.sin(t) * 1.20, 0), vec(math.cos(t), math.sin(t), 0)
        long = float(DICE.uniform(0.4, 1.0))
        line = [at(*(p + (0, 0, z)) + n * z * z * 0.2 * float(DICE.uniform(-1, 1))) for z in (-0.1, long * 0.6, long)]
        girder(hull, line, np.tile(m[:3, :3] @ n, (3, 1)), 0.13, 0.15, 0, BARE)
    soul(hull, m @ move(0, 0, -0.1), 0.78, 24, 1.0, (1, 0.86), 0.55)
    for x, y in ((0.7, 0.5), (-0.8, 0.2), (0.3, -0.7), (-0.4, 0.8), (0.95, -0.2)):
        hose(hull, [at(x, y, -0.05), at(x * 1.15, y * 1.1, 0.35), at(x * 1.25, y * 1.15 - 0.12, 0.7), at(x * 1.3 + float(DICE.normal(0, 0.2)), y * 1.2 - 0.4, 1.05)], 0.07)
    for k in range(18):  # a loom that has been torn in two
        t, r = float(DICE.uniform(0, 6.28)), float(DICE.uniform(0.85, 1.2))
        x, y, long = math.cos(t) * r, math.sin(t) * r * 0.86, float(DICE.uniform(0.4, 1.3))
        pipe(hull, [at(x, y, -0.05), at(x * 1.05, y * 1.05, long * 0.4), at(x * 1.05 + float(DICE.normal(0, 0.1)), y - 0.10, long * 0.8), at(x + float(DICE.normal(0, 0.2)), y - 0.30 * long, long)], float(DICE.choice([0.014, 0.02, 0.03])), 8, (HOT, RUBBER, BARE)[k % 3])


def turret(hull):
    """Under the belly, where the claw hangs: what is left of its turntable once it has been torn off."""
    m = look((0, -1.90, 1.2), (0, -1, 0), (0, 0, 1))
    lathe(hull, [(-0.25, 0.99), (0.10, 0.96), (0.16, 0.92), (0.16, 0.80), (0.08, 0.74), (0.0, 0.70), (-0.05, 0.0)], m, 28, codes=[SECONDARY, BARE, BARE, SECONDARY, BARE, MACHINERY], wear=[0, 1, 1, 1, 0.5, 0, 0], cap=(False, False))
    for k in range(12):
        t = 2 * math.pi * k / 12
        lathe(hull, [(0, 0.045), (0.05, 0.045), (0.06, 0.03)], m @ move(math.cos(t) * 0.86, math.sin(t) * 0.86, 0.16), 6, BARE, wear=[0.5, 1, 1])
        if k % 2:
            continue
        out = vec(math.cos(t + 0.3), math.sin(t + 0.3), 0)
        rag(hull, m @ matrix(out * 0.76 + (0, 0, 0.06), np.cross(out, (0, 0, 1)), out, vec(0, 0, 1)), 0.26, float(DICE.uniform(0.22, 0.45)), float(DICE.uniform(-0.7, 0)), (BARE, HOT)[k % 4 // 2], shade(DICE), rows=4)
    soul(hull, m @ move(0, 0, 0.02), 0.30, 20, 1.0, (1, 1), 0.5)
    for k in range(11):
        t, r, long = float(DICE.uniform(0, 6.28)), float(DICE.uniform(0.35, 0.62)), float(DICE.uniform(0.25, 0.55))
        x, y = math.cos(t) * r, math.sin(t) * r
        path = [(x, y, -0.05), (x * 1.05, y * 1.05, long * 0.5), (x * 0.95 + float(DICE.normal(0, 0.05)), y - 0.06, long)]
        pipe(hull, [(m @ np.array([*p, 1]))[:3] for p in path], (0.045, 0.02, 0.014)[k % 3], 8, (RUBBER, HOT, BARE)[k % 3], smooth=1)


# --- wings ----------------------------------------------------------------------------------

WING = Foil(
    [
        ((3.95, 0.02, 3.3), (3.95, 0.02, -5.7), 0.86),
        ((8.6, 0.48, -0.4), (8.6, 0.48, -6.4), 0.54),
        ((13.0, 0.98, -4.3), (13.0, 0.98, -8.2), 0.30),
        ((16.7, 1.52, -8.4), (16.7, 1.52, -10.3), 0.12),
    ]
)


def right_wing(model, rng):
    """The only wing he was born with: slim, swept, white, with a scythe in front."""
    geo = model.part("wing_r")
    foil_body(geo, WING, 0.02, 3, 12, scale=0.78)
    top = [
        ([(0.03, 0.012), (0.97, 0.012), (0.97, 0.11), (0.03, 0.09)], SECONDARY, None), ([(1.03, 0.012), (1.97, 0.012), (1.97, 0.13), (1.03, 0.11)], SECONDARY, None),
        ([(2.03, 0.012), (2.95, 0.012), (2.95, 0.16), (2.03, 0.13)], BARE, None),
        ([(0.03, 0.11), (0.62, 0.12), (0.62, 0.40), (0.03, 0.40)], PRIMARY, None), ([(0.03, 0.42), (0.50, 0.42), (0.50, 0.73), (0.03, 0.73)], PRIMARY, None),
        ([(0.52, 0.42), (0.97, 0.42), (0.97, 0.73), (0.52, 0.73)], PRIMARY, None), ([(0.64, 0.125), (0.97, 0.13), (0.97, 0.40), (0.64, 0.40)], PRIMARY, None),
        ([(1.03, 0.13), (1.44, 0.14), (1.52, 0.73), (1.03, 0.73)], PRIMARY, None), ([(1.47, 0.14), (1.72, 0.145), (1.80, 0.73), (1.55, 0.73)], FOIL, None),
        ([(1.75, 0.145), (1.97, 0.15), (1.97, 0.73), (1.83, 0.73)], PRIMARY, None), ([(2.03, 0.15), (2.45, 0.17), (2.45, 0.73), (2.03, 0.73)], PRIMARY, None),
        ([(2.48, 0.17), (2.95, 0.18), (2.95, 0.73), (2.48, 0.73)], ACCENT, None),
        ([(0.10, 0.76), (0.97, 0.76), (0.97, 0.985), (0.10, 0.985)], SECONDARY, None), ([(1.03, 0.76), (1.70, 0.76), (1.60, 0.985), (1.03, 0.985)], SECONDARY, {1: (4, -0.16, 0)}),
        ([(2.03, 0.76), (2.92, 0.76), (2.92, 0.985), (2.03, 0.985)], SECONDARY, None),
    ]  # fmt: skip
    for side in (1, -1):
        for i, (outline, code, torn) in enumerate(top):
            if side < 0 and code == PRIMARY:
                code = PRIMARY if i % 3 == 0 else SECONDARY
            foil_plate(geo, WING, side, outline, code, rng, 0.055, torn, tone=shade(rng, 0.6, 0.14))
    for a in (0.35, 0.8, 1.2, 2.3, 2.7):  # hinges of the flaps
        box(geo, (0.62, 0.10, 0.14), WING.top.frame(a, 0.745, 0.03), 0.02, BARE)
    light_strip(geo, WING.top, 0.985, 1.015, 0.16, 0.70, height=0.075, frame=0.018, db=0.18, emit=0.9)
    decal(geo, WING.top, 0.76, 0.57, 1.7, 1.0, "01", DECAL_DARK, turn=90, lift=0.075)
    decal(geo, WING.top, 0.80, 0.26, 1.15, 1.15, "emblem", DECAL_ACCENT, turn=90, lift=0.075, trim=(0.25, 0, 0.75, 1))
    decal(geo, WING.top, 1.24, 0.24, 0.9, 0.42, "no_step", DECAL_DARK, turn=90, lift=0.07)
    decal(geo, WING.top, 0.30, 0.22, 1.2, 0.5, "notes_b", DECAL_DARK, turn=90, lift=0.075)
    patch(geo, WING.top, 2.24, 0.40, 1.1, 1.0, 12, HOT, rng, 0.10, da=0.3, db=0.3)
    # Holes of old shots through the outer panel, with the ribs behind them
    for a, b, r in ((1.30, 0.52, 0.20), (1.86, 0.46, 0.15), (0.24, 0.62, 0.17)):
        port(geo, WING.top.frame(a, b, 0.05), r, HOT, inner=RUBBER, depth=0.16, height=0.03, sides=9)
    for a, b, r, side in ((1.36, 0.34, 0.055, 1), (1.18, 0.40, 0.07, 1), (0.98, 0.47, 0.06, 1), (0.72, 0.50, 0.075, 1), (2.6, 0.50, 0.05, 1), (0.9, 0.35, 0.07, -1), (1.6, 0.5, 0.06, -1)):
        hole(geo, WING.top if side > 0 else WING.bottom, a, b, r, 0.06, out=side < 0)
    for a, b, wide, long, kind in ((0.30, 0.30, 0.7, 0.55, "hatch"), (0.22, 0.86, 0.5, 0.7, "ribs"), (1.86, 0.36, 0.5, 0.4, "hatch"), (1.30, 0.86, 0.5, 0.5, "vent")):
        dress(geo, WING.top, a, b, wide, long, 0.08, 0.055, (SECONDARY, PRIMARY), kinds=(kind,), turn=0)
    dress(geo, WING.bottom, 0.5, 0.45, 1.1, 1.4, 0.10, 0.055, (SECONDARY,), kinds=("ducts",), turn=0)
    dress(geo, WING.bottom, 1.4, 0.45, 0.8, 0.8, 0.08, 0.055, (SECONDARY,), kinds=("terrace",), turn=0)
    # Fairings of the flaps below, with the screw that drives each of them; whiskers that let the charge out
    for a in (0.55, 1.25, 2.25):
        m = WING.bottom.frame(a, 0.80, 0.03)
        foot, n, aft = m[:3, 3], m[:3, 1], -m[:3, 2] if m[2, 2] > 0 else m[:3, 2]
        core(geo, Sweep([(foot - aft * 0.95, 0.03, 0.02), (foot - aft * 0.5 + n * 0.05, 0.10, 0.12), (foot + n * 0.08, 0.11, 0.15), (foot + aft * 0.6 + n * 0.06, 0.07, 0.10), (foot + aft * 1.05 + n * 0.03, 0.012, 0.012)], up=tuple(n), keel=1.0), 14, 18, 1.0, SECONDARY)
        pipe(geo, [foot - aft * 0.2 + n * 0.26, foot + aft * 0.75 + n * 0.12], 0.022, 8, BARE)
    for a in np.linspace(0.3, 2.9, 11):
        p = WING.top.points(np.array([a]), np.array([1.0]))[0]
        pipe(geo, [p + (0, -0.01, 0.03), p + (0.01, -0.015, -0.16), p + (0.03, -0.03 + float(DICE.normal(0, 0.03)), -0.36)], 0.007, 8, RUBBER)
    # Winglets
    for up, long, chord in ((1, 1.7, 1.5), (-1, 1.0, 1.1)):
        foot = vec(16.55, 1.5 + up * 0.02, -8.3)
        fin = Foil([(foot, foot + (0, 0, -1.9), 0.14), (foot + (0.25, up * long, -1.5), foot + (0.25, up * long, -1.5 - chord * 0.6), 0.06)], up=(1, 0, 0))
        foil_body(geo, fin, 0, 1, 2, PRIMARY if up > 0 else SECONDARY)
    lathe(geo, [(0, 0.07), (0.1, 0.06), (0.14, 0)], look((16.8, 1.52, -10.3), (0, 0, -1)), 8, LAMP, emit=[1, 1, 1], cap=(False, False))
    # Sinew that has crept from the hull into its root
    for path, r in (([(3.2, 0.9, 1.6), (4.1, 0.95, 1.2), (5.0, 0.55, 0.6), (6.0, 0.48, 0.5)], 0.14), ([(3.0, 0.72, -3.6), (4.0, 0.85, -3.3), (5.1, 0.50, -3.6)], 0.17), ([(3.1, -0.6, -0.5), (4.1, -0.7, -0.8), (5.3, -0.40, -0.9)], 0.18)):
        rope = sinew(geo, path, r, rng)
        vein(geo, rope, 0.28 if path[0][1] > 0 else 0.75, emit=0.8, width=0.07)

    # The scythe: his blade for the slash, long as the ship and still sharp
    base = vec(8.4, 0.52, 0.4)
    scythe(geo, [(8.55, 0.50, 0.2), (9.15, 0.44, 4.2), (9.10, 0.36, 8.2), (8.2, 0.26, 12.0), (6.7, 0.16, 14.9)], [0.95, 1.0, 0.86, 0.60, 0.05], 1)
    mount(geo, base, PRIMARY)
    tackle(geo, base)
    model.point("smoke_wing_r", (7.0, 0.7, -3.0), UP)
    # What he welds on when he has lost it once
    fix = model.part("patch_wing_r")
    for a, b, w, h, turn, code in ((0.45, 0.45, 2.6, 3.0, 11, ACCENT), (0.95, 0.58, 1.8, 2.4, -17, SECONDARY), (1.42, 0.36, 1.9, 1.7, 24, HOT), (2.1, 0.55, 2.2, 1.6, -8, BARE)):
        patch(fix, WING.top, a, b, w, h, turn, code, rng, 0.17, rivets=3, da=0.6, db=0.4, size=0.07)
    for a, b, w, h, turn, code in ((0.6, 0.5, 2.4, 2.8, -9, HOT), (1.6, 0.45, 2.0, 2.0, 13, ACCENT)):
        patch(fix, WING.bottom, a, b, w, h, turn, code, rng, 0.15, rivets=3, da=0.6, db=0.4, size=0.07)
    lashing(fix, look((4.7, 0.12, -1.3), (1, 0.1, 0), UP), 1.0, -0.4, 1.0, 5, 0.09, SINEW, per_turn=12, squash=(4.6, 0.62), rng=rng)
    rope = sinew(fix, [(3.6, 0.9, -1.4), (5.6, 0.95, -2.0), (8.0, 0.95, -2.6), (10.2, 0.98, -4.6), (12.4, 1.2, -6.2)], 0.17, rng)
    vein(fix, rope, 0.28, width=0.10, emit=1.0, steps=14)


def mount(geo, at, code):
    """Knuckle under the leading edge that carries a blade and its actuator."""
    lathe(geo, [(-0.55, 0.52), (-0.45, 0.62), (0.45, 0.62), (0.55, 0.52)], look(at, UP, (0, 0, 1)), 14, codes=[BARE, SECONDARY, BARE], wear=[0.6, 1, 1, 0.6])
    box(geo, (0.95, 0.62, 2.6), move(at[0], at[1], at[2] - 1.5), 0.10, code, tone=0.5, taper=0.10)
    vent(geo, move(at[0], at[1] + 0.31, at[2] - 1.8), 1.2, 0.5, 6, SECONDARY, BARE, height=0.05)
    for y in (0.62, -0.62):
        bolt(geo, move(at[0], at[1] + y * 0.88, at[2]) @ (np.eye(4) if y > 0 else rotate("z", 180)), 0.24, 0.12)


def tackle(geo, at):
    """What moves the scythe: a ram beside the arm, hoses, a clamp of four screws."""
    x, y, z = at
    ram(geo, (x - 0.62, y, z - 2.6), (x - 0.42, y + 0.05, z - 0.30), 0.10, UP, 0.55)
    for k in (-1, 1):
        hose(geo, [(x + 0.30 * k, y + 0.34, z - 2.7), (x + 0.36 * k, y + 0.56, z - 1.9), (x + 0.34 * k, y + 0.60, z - 0.9), (x + 0.22 * k, y + 0.70, z - 0.2)], 0.035, (RUBBER, HOT)[k > 0], 1)
    for t in range(6):
        a = math.pi / 3 * t
        for s in (1, -1):
            bolt(geo, move(x + math.cos(a) * 0.45, y + s * 0.55, z + math.sin(a) * 0.45) @ (np.eye(4) if s > 0 else rotate("z", 180)), 0.05, 0.05)


def scythe(geo, path, wide, inner):
    """Curved blade. `wide` is its width along the path, `inner` the side (sign of x) of the back."""
    ts = np.linspace(0, 1, 49)
    centre = Sweep([(p, w, 0.1) for p, w in zip(path, wide)], up=UP, keel=1.0)
    points = centre.centre(ts)
    _, side, _ = centre.axes(ts)
    side = side * np.sign(side[:, 0:1] * vec(*path[0])[0]) * inner  # outwards
    w = np.interp(ts, centre.t, wide)
    isle = Geo.new_isle()
    rows = []
    for p, s, k in zip(points, side, w):
        thick = 0.13 * (0.4 + 0.6 * k)
        edge = k * 0.62 - (0.05 * k * float(DICE.random()) if DICE.random() < 0.22 else 0)  # nicks of other hulls
        rows.append([p + s * edge, p + s * k * 0.10 + (0, thick, 0), p - s * k * 0.36 + (0, thick, 0), p - s * k * 0.44, p - s * k * 0.36 - (0, thick, 0), p + s * k * 0.10 - (0, thick, 0)])
    wear = (1.0, 0.7, 0.2, 0.6, 0.2, 0.7)
    rings = [[geo.vert(q, v) for q, v in zip(row, wear)] for row in rows]
    for one, two in zip(rings, rings[1:]):
        for j in range(6):
            geo.face((one[j], one[(j + 1) % 6], two[(j + 1) % 6], two[j]), BARE if j in (0, 5) else SECONDARY, isle, 0.75 if j in (0, 5) else 0.4)
    geo.face(rings[0], SECONDARY, isle)
    geo.face(rings[-1], BARE, isle)
    # A spine of steel is screwed to its back, with a line for the power
    spine_ = points - side * (w * 0.44)[:, None]
    girder(geo, spine_[1:38] - side[1:38] * 0.02, -side[1:38], 0.15, 0.07, -0.05, BARE)
    for k in range(3, 38, 3):
        for y in (1, -1):
            m = look(points[k] - side[k] * w[k] * 0.30 + (0, y * 0.13 * (0.4 + 0.6 * w[k]), 0), (0, y, 0), side[k])
            lathe(geo, [(-0.01, 0.034), (0.012, 0.032), (0.026, 0.02)], m, 6, BARE, wear=[0.4, 1, 1])
    hose(geo, [points[1] - side[1] * 0.56 + (0, 0.10, -0.6), points[2] - side[2] * 0.60 + (0, 0.09, 0), points[10] - side[10] * 0.58 + (0, 0.08, 0), points[18] - side[18] * 0.53 + (0, 0.07, 0), points[24] - side[24] * 0.40], 0.032)
    # Light in the fuller: an ember at rest, white hot in the slash
    for up in (1, -1):
        light = Geo.new_isle()
        strip = []
        for p, s, k in zip(points[1:-1], side[1:-1], w[1:-1]):
            thick = 0.13 * (0.4 + 0.6 * k)
            a, b = p + s * k * 0.01 + (0, up * (thick + 0.012), 0), p - s * k * 0.13 + (0, up * (thick + 0.012), 0)
            strip.append((geo.vert(a, 0, 0.32), geo.vert(b, 0, 0.32)))
        for (a0, b0), (a1, b1) in zip(strip, strip[1:]):
            quad = (a0, a1, b1, b0)
            c = np.cross(geo.v[quad[1]] - geo.v[quad[0]], geo.v[quad[2]] - geo.v[quad[0]])
            if c[1] * up > 0:
                quad = quad[::-1]
            geo.face(quad, STRIP, light, uv=((0, 0),) * 4, decal=0.0)


BORROWED = Foil(
    [
        ((-3.9, 0.0, 3.0), (-3.9, 0.0, -6.8), 1.25),
        ((-8.8, 0.02, 1.2), (-8.8, 0.02, -7.4), 1.12),
        ((-13.6, 0.10, -1.4), (-13.6, 0.10, -8.0), 0.92),
        ((-15.4, 0.14, -2.4), (-15.4, 0.14, -8.2), 0.84),
    ],
    blunt=(0.42, 0.22),
)


def left_wing(model, rng):
    """Wing of a rescue boat: a broad plank in rust red, torn off at the end, with a dead engine."""
    geo = model.part("wing_l")
    foil_body(geo, BORROWED, 0.02, 1.62, 6, scale=0.7)
    for b in (0.16, 0.46, 0.78):
        foil_spar(geo, BORROWED, b, 1.5, (2.55, 2.9, 2.3)[int(b * 3)], 0.20, scale=0.7)
    for a in (1.72, 1.95, 2.2):
        foil_rib(geo, BORROWED, a, 0.03, 0.96 - (a - 1.7) * 0.5, 0.11)
    panels = [
        ([(0.04, 0.012), (0.96, 0.012), (0.96, 0.14), (0.04, 0.14)], SECONDARY, None), ([(1.03, 0.012), (1.70, 0.012), (1.62, 0.14), (1.03, 0.14)], SECONDARY, {1: (3, -0.14, 0)}),
        ([(0.04, 0.16), (0.46, 0.16), (0.46, 0.50), (0.04, 0.50)], ACCENT, None), ([(0.49, 0.16), (0.96, 0.16), (0.96, 0.50), (0.49, 0.50)], ACCENT, None),
        ([(0.04, 0.52), (0.62, 0.52), (0.62, 0.76), (0.04, 0.76)], ACCENT, None), ([(0.65, 0.52), (0.96, 0.52), (0.96, 0.76), (0.65, 0.76)], PRIMARY, None),
        ([(1.03, 0.16), (1.52, 0.16), (1.40, 0.50), (1.03, 0.50)], ACCENT, None), ([(1.54, 0.16), (2.42, 0.17), (2.25, 0.50), (1.42, 0.50)], ACCENT, {1: (7, -0.42, 0)}),
        ([(1.03, 0.52), (1.80, 0.52), (1.66, 0.76), (1.03, 0.76)], ACCENT, {1: (5, -0.34, 0)}),
        ([(0.06, 0.79), (0.80, 0.79), (0.80, 0.98), (0.06, 0.98)], SECONDARY, None), ([(1.03, 0.79), (1.5, 0.79), (1.4, 0.98), (1.03, 0.98)], SECONDARY, {1: (3, -0.16, 0)}),
    ]  # fmt: skip
    for side in (1, -1):
        for i, (outline, code, torn) in enumerate(panels):
            if side > 0 and i == 4:
                continue  # an open bay on top: machinery and light
            if side < 0 and i in (3, 6):
                continue
            curl = (lambda a, _b: 0.30 * np.clip((a - 1.8) / 0.5, 0, 1) ** 2) if i == 7 and side > 0 else None
            foil_plate(geo, BORROWED, side, outline, code, rng, 0.075, torn, root=-0.12, curl=curl, gap=0.02, bevel=0.022)
    for z in (0.18, 0.36, 0.54):  # ribs in the open bay
        foil_rib(geo, BORROWED, z, 0.50, 0.78, 0.09, BARE, 0.92)
    guts(geo, BORROWED.top, 0.06, 0.60, 0.54, 0.74, -0.20, -0.03, 3)
    for a, r in ((0.16, 0.17), (0.47, 0.15)):  # two bottles that still hold pressure
        m = BORROWED.top.frame(a, 0.64, -0.12)
        lathe(geo, [(-0.62, 0.0), (-0.60, 0.06), (-0.54, r * 0.8), (-0.42, r), (0.42, r), (0.54, r * 0.8), (0.60, 0.06), (0.70, 0.05), (0.71, 0.0)], matrix(m[:3, 3], m[:3, 2], m[:3, 1], m[:3, 0]), 18, codes=[BARE, FOIL, FOIL, FOIL, FOIL, FOIL, BARE, BARE], wear=[1, 1, 1, 0.3, 0.3, 1, 1, 1, 1])
        for x in (-0.26, 0.26):
            lathe(geo, [(x - 0.04, r * 0.99), (x - 0.03, r * 1.10), (x + 0.03, r * 1.10), (x + 0.04, r * 0.99)], matrix(m[:3, 3], m[:3, 2], m[:3, 1], m[:3, 0]), 18, BARE, wear=[0, 1, 1, 0], cap=(False, False))
    run(geo, BORROWED.top, [(0.05, 0.10), (0.7, 0.12), (1.3, 0.13), (1.66, 0.18)], 0.034, 0.08, count=3, clips=1.1)
    for a, b, r, side in ((0.34, 0.40, 0.09, 1), (0.68, 0.30, 0.08, 1), (1.2, 0.46, 0.10, 1), (0.8, 0.30, 0.09, -1), (1.5, 0.35, 0.10, -1)):
        hole(geo, BORROWED.top if side > 0 else BORROWED.bottom, a, b, r, 0.085, out=side < 0)
    for a, b, wide, long, kind, side in ((0.24, 0.28, 0.9, 0.8, "hatch", 1), (1.34, 0.66, 0.7, 0.6, "ribs", 1), (0.30, 0.88, 0.8, 0.9, "vent", 1), (0.5, 0.35, 1.4, 1.6, "ducts", -1), (1.2, 0.60, 1.0, 1.0, "terrace", -1)):
        dress(geo, BORROWED.top if side > 0 else BORROWED.bottom, a, b, wide, long, 0.12, 0.08, (SECONDARY, ACCENT), kinds=(kind,), turn=0)
    for a, b, turn, long, r in ((0.66, 0.44, 100, 2.4, 0.07), (0.72, 0.70, 60, 2.0, 0.06), (0.36, 0.30, 130, 1.6, 0.055)):
        creep(geo, BORROWED.top, a, b, turn, long, r, 1, 0.8, 0.08)
    for k in range(10):  # what the tear has pulled out of the wing
        b = 0.14 + 0.075 * k
        p = BORROWED.top.points(np.array([1.72 + 0.35 * float(DICE.random())]), np.array([b]))[0] - (0, 0.35, 0)
        out = vec(-1, float(DICE.uniform(-0.5, 0.4)), float(DICE.uniform(-0.6, 0.2)))
        pipe(geo, [p, p + out * 0.5, p + out * 0.9 + (0, -0.12, -0.1), p + out * 1.1 + (0, -0.35, -0.35)], (0.016, 0.03, 0.02)[k % 3], 8, (HOT, RUBBER, BARE)[k % 3], smooth=1)
    surface = BORROWED.top
    decal(geo, surface, 0.50, 0.33, 2.8, 1.5, "rescue", DECAL_LIGHT, turn=-90, lift=0.115)
    decal(geo, surface, 1.28, 0.33, 1.5, 1.5, "05", DECAL_LIGHT, turn=-90, lift=0.115)
    decal(geo, BORROWED.bottom, 0.5, 0.64, 2.6, 1.2, "05", DECAL_LIGHT, turn=90, lift=0.115)
    patch(geo, surface, 1.10, 0.62, 1.5, 1.5, -13, PRIMARY, rng, 0.14, da=0.3, db=0.3)
    patch(geo, surface, 0.80, 0.24, 1.2, 1.4, 19, BARE, rng, 0.14, da=0.3, db=0.3)

    # Its own little engine, long dead
    pod = move(-10.9, -1.0, -3.4)
    lathe(geo, [(-2.6, 0.62), (-2.4, 0.80), (0.9, 0.86), (1.9, 0.74), (2.2, 0.60), (2.2, 0.48), (1.2, 0.42), (1.2, 0)], pod, 16, codes=[SECONDARY, ACCENT, PRIMARY, SECONDARY, BARE, RUBBER, MACHINERY], wear=[0, 1, 0.4, 0.6, 1, 1, 0, 0], tone=0.35)
    lathe(geo, [(-2.5, 0.62), (-3.4, 0.72), (-3.5, 0.66), (-2.6, 0.42), (-2.6, 0)], pod, 16, codes=[HOT, BARE, HOT, RUBBER], wear=[0, 1, 1, 0, 0], cap=(False, False), tone=0.7)
    for k in range(17):  # blades of its fan, some of them gone
        t = 2 * math.pi * k / 17
        if k not in (4, 5, 11):
            slab(geo, (0.15, 0.34, 0.012), pod @ matrix(vec(math.cos(t) * 0.25, math.sin(t) * 0.25, 1.34), vec(-math.sin(t), math.cos(t), 0), vec(math.cos(t), math.sin(t), 0), vec(0, 0, 1)) @ rotate("y", 32), BARE)
    lathe(geo, [(1.22, 0.10), (1.45, 0.09), (1.58, 0.05), (1.62, 0.0)], pod, 14, SECONDARY, wear=[0, 1, 1, 1], cap=(False, False))
    for z in (-1.4, 0.2):
        lathe(geo, [(z - 0.10, 0.84), (z - 0.08, 0.92), (z + 0.08, 0.92), (z + 0.10, 0.84)], pod, 16, BARE, wear=[0, 1, 1, 0], cap=(False, False))
    prism(geo, [(1.4, -0.12), (1.4, 0.12), (-1.8, 0.16), (-1.8, -0.16)], 0.9, move(-10.9, -0.35, -3.4), 0.03, SECONDARY)

    # Thick ropes carry the weight: this wing would fall off by itself
    for path, r in (
        ([(-2.6, 1.3, 1.6), (-3.8, 1.25, 1.2), (-5.2, 0.95, 0.4), (-6.9, 0.82, 0.2)], 0.24), ([(-2.2, 1.5, -2.8), (-3.6, 1.35, -2.6), (-5.4, 0.95, -3.0), (-7.4, 0.86, -3.6)], 0.27),
        ([(-2.6, -1.0, 0.8), (-3.8, -1.15, 0.6), (-5.4, -0.86, 0.2), (-7.0, -0.70, 0.0)], 0.25), ([(-2.4, -0.9, -3.4), (-3.7, -1.1, -3.6), (-5.6, -0.84, -3.8)], 0.22),
    ):  # fmt: skip
        rope = sinew(geo, path, r, rng, count=8)
        vein(geo, rope, 0.27 if path[0][1] > 0 else 0.75, width=0.11, emit=1.0, steps=11, lift=0.03)
    # Lines that hang from the torn end
    for y, z, long in ((0.1, -3.2, 5.0), (0.0, -4.8, 3.6), (0.15, -6.0, 6.2), (-0.1, -2.4, 2.6)):
        trailing(geo, (-13.6 - 0.5 * float(rng.random()), y, z), (-0.10, -0.10, -1), long, rng, 0.055, (RUBBER, HOT)[int(long) % 2])
    tatter(geo, (-11.6, 0.35, -7.2), (-13.4, 0.40, -7.3), (-0.05, -0.05, -1), 3.4, rng, strips=4)

    # The other blade: a bulkhead sawn into a cleaver, with the holes of its rivets
    cleaver(geo, rng)
    model.point("smoke_wing_l", (-8.0, 0.8, -3.6), UP)
    fix = model.part("patch_wing_l")
    for a, b, w, h, turn, code in ((0.33, 0.62, 3.1, 2.6, -12, PRIMARY), (0.95, 0.40, 2.6, 2.8, 15, SECONDARY), (1.55, 0.52, 2.4, 3.0, -21, PRIMARY), (2.05, 0.32, 2.4, 2.0, 7, HOT)):
        patch(fix, BORROWED.top, a, b, w, h, turn, code, rng, 0.24, rivets=3, da=0.6, db=0.4, size=0.08)
    for a, b, w, h, turn, code in ((0.7, 0.35, 2.8, 2.6, 8, PRIMARY), (1.3, 0.6, 2.2, 2.4, -14, HOT)):
        patch(fix, BORROWED.bottom, a, b, w, h, turn, code, rng, 0.2, rivets=3, da=0.6, db=0.4, size=0.08)
    lashing(fix, look((-4.9, 0.0, -1.9), (-1, 0, 0), UP), 1.0, -0.3, 1.3, 5, 0.12, SINEW, per_turn=12, squash=(5.0, 0.86), rng=rng)
    rope = sinew(fix, [(-3.4, 1.2, -4.6), (-6.0, 0.98, -5.2), (-9.0, 0.86, -5.2), (-11.6, 0.70, -4.6), (-13.2, 0.5, -3.6)], 0.2, rng)
    vein(fix, rope, 0.28, width=0.12, emit=1.0, steps=14)


def cleaver(geo, rng):
    x = -8.3
    m = matrix(vec(x, -0.05, 0.6), vec(1, 0, 0), vec(0, 1, 0), vec(0.05, 0.012, 1))
    outline = tear([(0.0, 0.62), (8.4, 0.52), (10.6, -0.10), (9.4, -0.62), (0.0, -0.62)], {3: (6, 0.0, 0.34)}, rng)
    prism(geo, outline, 0.26, m, 0.05, SECONDARY, side_code=BARE, tone=0.6)
    # Ground edge on the outside, cut by hand
    edge = [(0.8, -0.60), (8.9, -0.58), (10.2, -0.16), (8.6, -0.30), (0.8, -0.34)]
    for s in (1, -1):
        face = Plane(m @ move(0, s * 0.13, 0) @ (np.eye(4) if s > 0 else rotate("z", 180)))
        pts = edge if s > 0 else [(a, -b) for a, b in edge]
        plate(geo, face, pts, [(0, -0.02, 0), (0, 0.012, 1), (0.01, 0.02, 1)], BARE, tone=0.8)
        light_strip(geo, face, 1.2, 8.2, s * 0.10 - 0.06, s * 0.10 + 0.06, height=0.035, frame=0.03, emit=0.32)
        for z in (2.0, 3.4, 4.8, 6.2, 7.6):
            port(geo, face.m @ move(s * 0.36, 0.0, z), 0.10, BARE, inner=RUBBER, depth=0.06, height=0.02, sides=8)
        decal(geo, face, 4.6, s * -0.12, 2.2, 0.36, "hazard", DECAL_ACCENT, turn=90 * s, lift=0.03)
    # Two clamps bite into it, and a brace that was a door hinge once
    for z in (0.5, 2.0):
        box(geo, (1.7, 0.72, 0.42), m @ move(0, 0, z), 0.06, BARE if z < 1 else HOT)
        for sx in (0.62, -0.62):
            bolt(geo, m @ move(sx, 0.36, z), 0.13, 0.09)
    pipe(geo, [(x + 0.4, 0.4, 3.4), (x + 1.3, 0.5, 1.6), (x + 2.2, 0.5, -0.2)], 0.12, 7, BARE)
    box(geo, (1.3, 0.8, 2.4), move(x, 0.0, -0.8), 0.12, HOT, tone=0.3)


# --- engine ---------------------------------------------------------------------------------


def engine(model, rng):
    """Motor of a freighter, three sizes too large, sewn on at the neck."""
    geo = model.part("engine")
    m = look((0, 1.0, -7.2), (0, 0, -1))  # z runs aft
    shape = Tube(lambda z: np.interp(z, [0, 1.4, 2.6, 5.4, 6.9], [2.05, 2.95, 3.15, 3.10, 2.62]), m)
    lathe(geo, [(z, float(shape.radius(np.array([z]))[0]) - 0.34) for z in (0.1, 1.4, 2.6, 4.0, 5.4, 6.8)], m, 20, MACHINERY)
    gone = {(1, 2), (1, 3), (2, 9), (0, 7), (3, 5)}
    for ring, (z0, z1) in enumerate(((0.15, 1.25), (1.45, 3.05), (3.55, 5.15), (5.35, 6.75))):
        for k in range(12):
            if (ring, k) in gone:
                for z in np.linspace(z0 + 0.1, z1 - 0.1, 4):
                    bs = np.linspace(k * 30 + 1, k * 30 + 29, 3)
                    girder(geo, *shape.at(np.full(3, z), bs), 0.16, 0.16, 0.10, HOT if ring == 1 else SECONDARY)
                if ring == 1:
                    bed(geo, shape, [(z0 + 0.1, k * 30 + 2), (z1 - 0.1, k * 30 + 2), (z1 - 0.1, k * 30 + 28), (z0 + 0.1, k * 30 + 28)], 0.28, 0.8, da=0.6, db=10)
                continue
            code = (SECONDARY, PRIMARY if k % 4 else ACCENT, PRIMARY if k % 3 else SECONDARY, HOT)[ring]
            outline = [(z0, k * 30 + 0.8), (z1, k * 30 + 0.8), (z1, k * 30 + 29.2), (z0, k * 30 + 29.2)]
            ragged = (ring, k) in {(1, 4), (2, 8), (2, 10)}
            if ragged:
                outline = tear(outline, {1: (4, -0.45, 0)}, rng)
            plate(geo, shape, outline, sheet(0.08 * float(rng.uniform(0.8, 1.5)), -0.36, 0.03, 0.02), code, da=None if ragged else 1.2, db=None if ragged else 15, tone=shade(rng, 0.4))
    # Ring of light in the waist, and a dead one behind it
    lathe(geo, [(3.10, 3.0), (3.12, 3.30), (3.24, 3.30), (3.24, 3.22), (3.38, 3.22), (3.38, 3.30), (3.50, 3.30), (3.52, 3.0)], m, 32, codes=[RUBBER, RUBBER, RUBBER, STRIP, RUBBER, RUBBER, RUBBER],
          wear=[0, 1, 0.5, 0, 0, 0.5, 1, 0], emit=[0, 0, 0, 0.75, 0.75, 0, 0, 0], cap=(False, False))  # fmt: skip
    decal(geo, shape, 4.35, 60, 1.7, 0.85, "danger", DECAL_DARK, turn=180, lift=0.13)
    patch(geo, shape, 2.2, 128, 1.7, 1.3, 14, FOIL, rng, 0.18, da=0.5, db=10)
    patch(geo, shape, 4.5, 212, 1.8, 1.4, -10, BARE, rng, 0.18, da=0.5, db=10)
    for angle, code in ((100, SECONDARY), (330, HOT), (240, SECONDARY)):  # pumps outside
        pod = shape.frame(2.6, angle, 0.1)
        box(geo, (0.9, 0.55, 2.4), pod @ move(0, 0.2, 0), 0.09, code)
        pipe(geo, [(pod @ np.array([0.2, 0.3, 1.1, 1]))[:3], (pod @ np.array([0.2, 0.42, 1.8, 1]))[:3], (pod @ np.array([0.25, 0.12, 2.8, 1]))[:3]], 0.10, 7, BARE, smooth=1)
    for z, r in ((1.38, 0.055), (3.62, 0.04), (5.24, 0.05)):  # pipes around the drum, with couplings
        ring = [(m @ np.array([math.cos(t) * k, math.sin(t) * k, z + 0.03 * math.sin(3 * t), 1]))[:3] for t in np.linspace(0.3, 2 * math.pi - 0.5, 40) for k in (float(shape.radius(np.array([z]))[0]) + 0.14,)]
        pipe(geo, ring, r, 8, (HOT, BARE, SECONDARY)[int(z) % 3])
        for i in range(4, 32, 7):
            box(geo, (r * 3.4, r * 3.4, r * 2.2), look(ring[i], ring[i + 1] - ring[i - 1], ring[i] - m[:3, 3]), r * 0.4, SECONDARY)
    run(geo, shape, [(0.5, 196), (2.0, 200), (3.6, 190), (5.9, 194)], 0.05, 0.12, count=3, clips=0.9)
    run(geo, shape, [(0.6, 22), (2.2, 18), (4.4, 24), (6.2, 20)], 0.045, 0.12, count=2, clips=0.9)
    for z, b, wide, long, kind in ((2.2, 45, 0.9, 0.9, "hatch"), (4.4, 105, 1.0, 0.9, "ducts"), (4.4, 165, 0.9, 1.0, "vent"), (2.3, 285, 0.9, 0.9, "ribs"), (4.3, 310, 0.9, 0.9, "terrace")):
        dress(geo, shape, z, b, wide, long, 0.14, 0.10, (SECONDARY, HOT), kinds=(kind,), turn=0)
    for z, b, turn, long, r in ((2.6, 63, -10, 2.2, 0.08), (2.4, 153, 15, 2.6, 0.085), (2.7, 243, -20, 2.0, 0.08)):
        creep(geo, shape, z, b, turn, long, r, 1, 0.8, 0.11)
    # Bell
    nozzle(geo, m @ move(0, 0, 6.35) @ np.diag([3.25, 3.25, 3.0, 1]), rng, 16, 28, gone=(3, 4, 11), bent=(5, 12))
    # Sinew over the joint: eight ropes that grip the drum
    for k in range(8):
        t = math.radians(45 * k + 18)
        c, s = math.cos(t), math.sin(t)
        reach = 1.7 + 1.0 * float(rng.random())
        path = [(c * 1.35, 0.75 + s * 1.2, -6.2), (c * 2.0, 0.9 + s * 1.85, -7.2), (c * 3.05, 1 + s * 3.05, -8.6), (c * 3.28, 1 + s * 3.28, -8.7 - reach)]
        rope = sinew(geo, path, 0.19, rng, ends=(0.5, 0.2))
        # The side of the rope that looks outwards
        ends = np.arange(8) / 8
        out = rope.at(np.full(8, 0.5), ends)[1] @ vec(c, s, 0)
        if k % 2 == 0:
            vein(geo, rope, float(ends[int(np.argmax(out))]), width=0.10, emit=0.9, steps=10, lift=0.03)
    for x, y, long in ((1.7, -1.6, 4.4), (-1.9, -1.2, 5.6), (-2.6, 0.6, 3.2)):
        trailing(geo, (x, y, -13.4), (x * 0.02, -0.05, -1), long, rng, 0.07)
    model.point("exhaust_tail", (0, 1.0, -16.7), (0, 0, -1), 1.75)
    model.point("smoke_engine", (0, 3.4, -10.5), UP)
    fix = model.part("patch_engine")
    for z, b, w, h, turn, code in ((2.4, 75, 2.6, 2.4, 9, ACCENT), (4.5, 140, 2.4, 2.2, -14, PRIMARY), (3.0, 10, 2.2, 2.8, 12, SECONDARY), (3.6, 265, 2.8, 2.4, -8, PRIMARY)):
        patch(fix, shape, z, b, w, h, turn, code, rng, 0.26, rivets=3, da=1.2, db=15, size=0.08)
    lashing(fix, m, lambda z: float(shape.radius(np.array([z]))[0]) + 0.10, 0.9, 5.4, 3.5, 0.13, SINEW, per_turn=16, rng=rng)


# --- claw -----------------------------------------------------------------------------------


def link(geo, p, q, h, code, rng):
    """One member of the arm: two cheeks with pressed edges and lightening holes, a ram between them, hoses
    along the top."""
    d = q - p
    long = float(np.linalg.norm(d))
    beam = look((p + q) / 2, d, (1, 0, 0))  # y runs across the arm, x along its height
    outline = [(-long / 2 - 0.34, -h * 0.72), (-long * 0.2, -h * 0.86), (long / 2 + 0.34, -h * 0.55), (long / 2 + 0.34, h * 0.55), (long * 0.05, h), (-long / 2 - 0.34, h * 0.72)]
    for s in (1, -1):
        cheek = beam @ move(0, s * 0.46, 0) @ (np.eye(4) if s > 0 else rotate("z", 180))
        face = Plane(cheek)
        shape = outline if s > 0 else [(a, -b) for a, b in outline]
        plate(geo, face, shape, [(0.0, -0.11, 0.6), (0, 0.075, 0.9), (0.025, 0.10, 1), (0.085, 0.10, 0.8), (0.11, 0.055, 0.1)], code, da=0.4, db=0.3, tone=shade(rng, 0.4))
        plate(geo, face, shape, [(0.0, -0.10, 0.6), (0.02, -0.115, 0.6)], SECONDARY)
        for t, r in ((-0.26, 0.15), (0.0, 0.19), (0.25, 0.14)):
            m = cheek @ move(0, 0.055, t * long)
            lathe(geo, [(-0.01, r * 1.30), (0.03, r * 1.25), (0.034, r * 1.08), (0.004, r), (0.003, 0)], m @ rotate("x", -90), 20, codes=[SECONDARY, BARE, SECONDARY, RUBBER], wear=[0, 1, 1, 0, 0], cap=(False, False))
        for a, b in ((-0.42, 0.42), (-0.42, -0.42), (-0.13, 0.55), (0.13, 0.5), (0.40, 0.33), (0.40, -0.33), (-0.12, -0.52), (0.13, -0.46)):
            bolt(geo, cheek @ move(b * h, 0.055, a * long), 0.036, 0.034)
    ram(geo, p + d * 0.10, p + d * 0.90, 0.17, (1, 0, 0), 0.52)
    for t in (0.22, 0.5, 0.78):  # spacers with their nuts
        lathe(geo, [(-0.60, 0.05), (-0.58, 0.075), (-0.52, 0.075), (-0.51, 0.05), (0.51, 0.05), (0.52, 0.075), (0.58, 0.075), (0.60, 0.05)], look(p + d * t + beam[:3, 0] * h * 0.55 * (1 if t != 0.5 else -1), (1, 0, 0)), 6, BARE, wear=[1] * 8)
    return beam


def knuckle(geo, p, r, axis=(1, 0, 0), wide=0.86):
    """Joint: a drum between two flanges, a ring of screws and a large nut on each side."""
    m = look(p, axis)
    lathe(geo, [(-wide, r * 0.66), (-wide * 0.95, r * 0.92), (-wide * 0.90, r), (-wide * 0.70, r), (-wide * 0.66, r * 0.90), (-wide * 0.62, r * 0.80), (wide * 0.62, r * 0.80), (wide * 0.66, r * 0.90), (wide * 0.70, r), (wide * 0.90, r), (wide * 0.95, r * 0.92), (wide, r * 0.66)], m, 28,
          codes=[SECONDARY, BARE, SECONDARY, BARE, SECONDARY, HOT, SECONDARY, BARE, SECONDARY, BARE, SECONDARY], wear=[0.2, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0.2])  # fmt: skip
    for z in (-0.34, 0.0, 0.34):  # grooves of the seals
        lathe(geo, [(z * wide - 0.03, r * 0.79), (z * wide - 0.02, r * 0.845), (z * wide + 0.02, r * 0.845), (z * wide + 0.03, r * 0.79)], m, 28, BARE, wear=[0, 1, 1, 0], cap=(False, False))
    for s in (1, -1):
        side = m @ move(0, 0, s * wide) @ (np.eye(4) if s > 0 else rotate("y", 180))
        lathe(geo, [(-0.02, r * 0.46), (0.05, r * 0.44), (0.06, r * 0.34)], side, 18, BARE, wear=[0, 1, 1])
        lathe(geo, [(0.05, r * 0.26), (0.14, r * 0.26), (0.16, r * 0.20)], side, 6, HOT, wear=[0.4, 1, 1])
        for k in range(8):
            t = 2 * math.pi * k / 8
            bolt(geo, side @ move(math.cos(t) * r * 0.57, math.sin(t) * r * 0.57, 0) @ rotate("x", 90), 0.032, 0.03)


def claw(model, rng):
    """Grab of a salvage tug on a folding arm. It never lets go of the last thing it has taken."""
    geo = model.part("claw")
    base = look((0, -2.0, 1.2), (0, -1, 0), (0, 0, 1))
    lathe(geo, [(-0.3, 1.0), (0.06, 1.12), (0.10, 1.17), (0.28, 1.17), (0.32, 1.12), (0.42, 0.98), (0.46, 0.9), (0.50, 0.96), (0.58, 0.96), (0.62, 0.86), (0.9, 0.80)], base, 36, codes=[SECONDARY, BARE, BARE, BARE, SECONDARY, SECONDARY, HOT, HOT, HOT, HOT], wear=[0, 0.6, 1, 1, 1, 0.4, 0.3, 1, 1, 0.3, 0.3])
    for k in range(16):  # the ring on which it turns
        t = 2 * math.pi * k / 16
        bolt(geo, base @ move(math.cos(t) * 1.045, math.sin(t) * 1.045, 0.34) @ rotate("x", 90), 0.045, 0.05)
    for k in range(40):
        t = 2 * math.pi * k / 40
        slab(geo, (0.075, 0.07, 0.16), base @ matrix(vec(math.cos(t) * 1.185, math.sin(t) * 1.185, 0.19), vec(-math.sin(t), math.cos(t), 0), vec(math.cos(t), math.sin(t), 0), vec(0, 0, 1)), BARE)
    joints = [vec(0, -2.9, 1.2), vec(0, -5.1, -0.1), vec(0, -5.0, 4.5)]
    link(geo, joints[0], joints[1], 0.50, PRIMARY, rng)
    link(geo, joints[1], joints[2], 0.55, ACCENT, rng)
    for p, r in zip(joints, (0.66, 0.74, 0.62)):
        knuckle(geo, p, r)
    # Two rams across the elbow carry the load; what feeds them runs over the joints
    for x in (0.30, -0.30):
        ram(geo, (x, -2.72, 2.02), (x, -4.52, 3.10), 0.13, (1, 0, 0), 0.56, SECONDARY)
        box(geo, (0.26, 0.34, 0.42), move(x, -4.62, 3.16), 0.04, SECONDARY)
        box(geo, (0.26, 0.30, 0.42), move(x, -2.58, 1.98), 0.04, SECONDARY)
    for x, code in ((0.16, RUBBER), (0.0, RUBBER), (-0.15, HOT)):
        hose(geo, [(x, -2.6, 0.45), (x * 1.6, -3.5, -0.20), (x * 2.0, -4.9, -1.02), (x * 1.8, -5.85, -0.55), (x * 1.4, -5.72, 0.9), (x, -5.62, 2.4), (x * 1.4, -5.70, 3.6), (x * 2.2, -5.75, 4.5)], 0.055, code)
    for z in (0.7, 1.9, 3.2):
        box(geo, (0.62, 0.12, 0.10), move(0, -5.62, z), 0.02, BARE)
    # Palm: a drum with a collar of screws, a toothed ring, a pusher in the middle
    palm = look((0, -5.0, 4.6), (0, 0, 1))
    lathe(geo, [(-0.3, 0.6), (-0.1, 0.92), (0.1, 1.15), (0.30, 1.22), (0.34, 1.30), (0.42, 1.36), (0.7, 1.36), (0.74, 1.30), (0.96, 1.30), (1.04, 1.26), (1.1, 1.12), (1.08, 1.0), (0.8, 0.84), (0.78, 0)], palm, 36,
          codes=[SECONDARY, SECONDARY, SECONDARY, BARE, BARE, SECONDARY, BARE, PRIMARY, BARE, BARE, RUBBER, RUBBER, MACHINERY], wear=[0, 0.4, 0.6, 1, 1, 1, 1, 0.6, 1, 1, 1, 0.5, 0, 0])  # fmt: skip
    for k in range(18):
        t = 2 * math.pi * (k + 0.5) / 18
        m = palm @ matrix(vec(math.cos(t) * 1.365, math.sin(t) * 1.365, 0.56), vec(-math.sin(t), math.cos(t), 0), vec(math.cos(t), math.sin(t), 0), vec(0, 0, 1))
        bolt(geo, m, 0.05, 0.045)
    lathe(geo, [(0.6, 0.30), (0.9, 0.30), (0.92, 0.20), (1.35, 0.20), (1.36, 0.42), (1.48, 0.46), (1.54, 0.40), (1.55, 0.0)], palm, 20, codes=[SECONDARY, BARE, BARE, SECONDARY, BARE, SECONDARY, RUBBER], wear=[0, 1, 0, 0, 1, 1, 1, 0])
    for k in range(5):
        t = 2 * math.pi * k / 5 + 0.5
        hose(geo, [(palm @ np.array([math.cos(t + u) * r, math.sin(t + u) * r, z, 1]))[:3] for r, z, u in ((0.72, -0.18, 0), (1.05, -0.32, 0.12), (1.42, 0.1, 0.2), (1.44, 0.5, 0.22))], 0.045, (RUBBER, HOT)[k % 2], 1)

    def finger(target, angle):
        t = math.radians(angle)
        out = vec(math.cos(t), math.sin(t), 0)
        side = vec(-out[1], out[0], 0)
        at = vec(0, -5.0, 0)
        joints = [at + out * 1.10 + (0, 0, 5.3), at + out * 2.25 + (0, 0, 7.2), at + out * 1.95 + (0, 0, 9.3), at + out * 0.42 + (0, 0, 11.3)]
        sizes = ((0.40, 0.36), (0.36, 0.34), (0.26, 0.28))
        for i, (p, q) in enumerate(zip(joints[:2], joints[1:])):
            d = q - p
            long = float(np.linalg.norm(d))
            (w0, h0), (w1, h1) = sizes[i], sizes[i + 1]
            bone = look(p, d, out)  # y looks away from the prey
            for s in (1, -1):  # side plates, waisted, with a hole for the pin at both ends
                shape = [(-0.20, -h0 * 0.7), (-0.05, -h0), (long * 0.35, -h0 * 0.62), (long * 0.7, -h1 * 0.66), (long + 0.05, -h1 * 1.0), (long + 0.18, -h1 * 0.6), (long + 0.18, h1 * 0.6), (long + 0.05, h1), (long * 0.6, h1 * 0.95), (long * 0.3, h0 * 0.95), (-0.05, h0), (-0.20, h0 * 0.7)]
                prism(target, shape, 0.09, bone @ matrix(vec(s * (w0 + w1) * 0.42, 0, 0), vec(0, 1, 0), vec(s, 0, 0), vec(0, 0, 1)), 0.018, SECONDARY, side_code=BARE, tone=0.35 + 0.2 * i, support=0.03)
                for z, y in ((long * 0.24, 0.0), (long * 0.5, 0.02), (long * 0.74, 0.0)):
                    m = bone @ matrix(vec(s * ((w0 + w1) * 0.42 + 0.046), y, z), vec(0, 0, 1), vec(0, 1, 0), vec(s, 0, 0))
                    lathe(target, [(-0.01, h1 * 0.40), (0.014, h1 * 0.36), (0.003, h1 * 0.30), (0.002, 0)], m, 14, codes=[BARE, RUBBER, RUBBER], wear=[0.5, 1, 0, 0], cap=(False, False))
            core_ = bone @ move(0, 0, long / 2)
            box(target, ((w0 + w1) * 0.62, (h0 + h1) * 0.42, long * 0.80), core_, 0.04, MACHINERY)
            # Armour on the back, bowed, screwed on, with a scar or two
            back = Tube((w0 + w1) * 0.62, matrix(bone[:3, 3] + bone[:3, 1] * (max(h0, h1) * 1.05 - (w0 + w1) * 0.62 + 0.10), -bone[:3, 0], bone[:3, 1], bone[:3, 2]))
            shell = [(long * 0.06, 32), (long * 0.80, 36), (long * 0.93, 90), (long * 0.80, 144), (long * 0.06, 148), (long * 0.0, 90)]
            plate(target, back, shell, [(0.02, -0.14, 0), (0, -0.01, 0.8), (0.03, 0.025, 1), (0.10, 0.03, 0.2)], (ACCENT, PRIMARY)[i], da=0.22, db=12, tone=shade(rng))
            for a in (0.14, 0.42, 0.70):
                for b in (50, 130):
                    bolt(target, back.frame(long * a, b, 0.03), 0.028, 0.024)
            # A ram under it for the next joint, and a rod that never lets go
            foot, head = p + d * 0.16 + bone[:3, 1] * (h0 * 0.2), p + d * 0.88 + bone[:3, 1] * (h1 * 0.55)
            for x in (-0.13, 0.13):
                ram(target, foot + side * x, head + side * x, 0.055, side, 0.5, HOT)
            # Teeth on the inside, for a grip
            for k in range(5):
                z = long * (0.20 + 0.15 * k)
                m = bone @ matrix(vec(0, -(h0 + (h1 - h0) * z / long) * 0.70, z), vec(1, 0, 0), vec(0, -1, 0), vec(0, 0, -1))
                prism(target, [(-0.08, -w1 * 0.62), (0.08, -w1 * 0.62), (0.08, w1 * 0.62), (-0.08, w1 * 0.62)], 0.16, m, 0.012, BARE, taper=0.055)
        for p, r in zip(joints[:3], (0.34, 0.33, 0.27)):
            m = look(p, side)
            lathe(target, [(-r * 1.65, r * 0.5), (-r * 1.6, r * 0.92), (-r * 1.5, r), (-r * 1.12, r), (-r * 1.05, r * 0.86), (r * 1.05, r * 0.86), (r * 1.12, r), (r * 1.5, r), (r * 1.6, r * 0.92), (r * 1.65, r * 0.5)], m, 22, codes=[SECONDARY, BARE, BARE, SECONDARY, HOT, SECONDARY, BARE, BARE, SECONDARY], wear=[0.3, 1, 1, 1, 0.2, 0.2, 1, 1, 1, 0.3])
            for s in (1, -1):
                lathe(target, [(0, r * 0.42), (r * 0.18, r * 0.42), (r * 0.22, r * 0.32)], m @ move(0, 0, s * r * 1.64) @ (np.eye(4) if s > 0 else rotate("y", 180)), 6, BARE, wear=[0.4, 1, 1])
        talon(target, joints[2], joints[3], out, side)
        # Hoses across the knuckles
        for x in (0.14, -0.12):
            hose(target, [joints[0] + out * 0.30 + side * x + (0, 0, -0.35), joints[0] + out * 0.62 + side * x + (0, 0, 0.5), joints[0] + out * 1.05 + side * x + (0, 0, 1.2), joints[1] + out * 0.52 + side * x + (0, 0, 0.1), joints[1] + out * 0.50 + side * x + (0, 0, 0.7)], 0.040, RUBBER)

    finger(geo, 35)
    finger(geo, 145)
    jaw = model.part("claw_jaw")
    finger(jaw, 270)
    model.pivot("claw", (0, -2.2, 1.2))
    model.pivot("claw_jaw", (0, -6.1, 5.3))
    loot(geo, rng)
    rope = sinew(geo, [(0.5, -1.7, 3.2), (0.9, -3.0, 3.6), (0.7, -4.2, 4.0), (0.5, -4.6, 4.9)], 0.16, rng)
    vein(geo, rope, 0.02, emit=0.9, width=0.08)
    rope = sinew(geo, [(-0.7, -1.6, -1.6), (-0.9, -3.2, -1.2), (-0.8, -4.6, -0.2)], 0.18, rng)
    vein(geo, rope, 0.5, emit=0.9, width=0.08)
    rope = sinew(geo, [(-0.55, -4.75, 3.2), (-0.95, -4.7, 4.3), (-1.30, -4.4, 5.4), (-1.6, -4.05, 6.4)], 0.10, rng)
    vein(geo, rope, 0.25, emit=0.8, width=0.05)
    model.point("smoke_claw", (0, -3.0, 2.0), (0, -1, 0.2))
    fix = model.part("patch_claw")
    arm = Plane(look((0, -4.5, 2.1), (0, 0.02, 1), UP))
    patch(fix, arm, 0, 0, 1.5, 2.6, 7, PRIMARY, rng, 0.12, rivets=4, size=0.06)
    lashing(fix, look((0, -5.05, 0.6), (0, 0.02, 1), UP), 0.95, 0, 3.0, 6, 0.10, SINEW, per_turn=12, squash=(1.0, 0.9), rng=rng)


def talon(geo, p, q, out, side):
    """Last joint of a finger: a hooked blade with a thick back and a sawn inner edge, worn bright."""
    steps = 25
    ts = np.linspace(0, 1, steps)
    knee = p * 0.42 + q * 0.58 + out * 0.42 + (0, 0, 0.30)
    path = p * ((1 - ts) ** 2)[:, None] + knee * (2 * ts * (1 - ts))[:, None] + q * (ts**2)[:, None]
    way = unit(np.gradient(path, axis=0))
    back = unit(np.cross(way, side))
    back = back * np.sign(back @ out)[:, None]
    isle, rings = Geo.new_isle(), []
    for k, (c, b, t) in enumerate(zip(path, back, ts)):
        size = (1 - t) ** 0.75 + 0.02
        w, h = 0.25 * size, 0.34 * size
        saw = (0.0, 0.10, -0.09)[k % 3] * size if 3 < k < steps - 3 else 0.0
        ring = [(0, h), (w * 0.72, h * 0.78), (w, h * 0.15), (w * 0.66, -h * 0.35), (0.012, -h * 1.0 - saw), (-0.012, -h * 1.0 - saw), (-w * 0.66, -h * 0.35), (-w, h * 0.15), (-w * 0.72, h * 0.78)]
        rings.append([geo.vert(c + side * x + b * y, v) for (x, y), v in zip(ring, (1, 0.8, 0.5, 0.7, 1, 1, 0.7, 0.5, 0.8))])
    for one, two in zip(rings, rings[1:]):
        for k in range(9):
            j = (k + 1) % 9
            geo.face((one[k], one[j], two[j], two[k]), SECONDARY if k in (1, 6, 0, 7, 8) else BARE, isle, 0.45)
    geo.face(rings[0], SECONDARY, isle)
    geo.face(rings[-1], BARE, isle)
    for s in (1, -1):  # cheeks that clamp the blade
        m = look(p + (q - p) * 0.12 + side * s * 0.225, side * s, way[2])
        plate(geo, Plane(m @ rotate("x", 90)), [(-0.20, -0.20), (0.34, -0.12), (0.34, 0.12), (-0.20, 0.20)], [(0, -0.05, 0), (0, 0.05, 0.8), (0.02, 0.065, 1)], SECONDARY)


def loot(geo, rng):
    """Half a cockpit of some other ship, crushed. Its lamp still asks for help."""
    m = move(0, -4.9, 8.0) @ rotate("y", 24) @ rotate("x", -18) @ rotate("z", 12)
    crate = Loft([(-1.5, [(0.7, 0.9), (1.1, 0.5), (1.0, -0.6), (0.6, -0.9)]), (0.0, [(0.9, 1.15), (1.35, 0.6), (1.25, -0.6), (0.7, -1.0)]), (1.5, [(0.5, 0.7), (0.9, 0.4), (0.8, -0.4), (0.4, -0.7)])], m=m, bulge=0.04)
    armour(geo, crate, [seam(z, [0, 0.1, 0.1, 0]) for z in (1.4, 0.4, -0.6, -1.45)], range(8), lambda bay, f: None if (bay * 3 + f) % 5 == 0 else {"code": (PRIMARY, SECONDARY, PRIMARY, ACCENT)[(bay + f) % 4], "tear": {2: (3, 0.25, 0)} if f % 3 == 0 else None, "curl": 0.12}, rng, inset=0.16, height=0.05, da=0.8, frames=False)  # fmt: skip
    pipe(geo, [(m @ np.array([0.5, 1.0, z, 1]))[:3] for z in (-1.2, 0.1, 1.2)], 0.05, 6, BARE)
    lathe(geo, [(0, 0.14), (0.12, 0.12), (0.2, 0)], look((m @ np.array([0.55, 1.12, 0.6, 1]))[:3], m[:3, 1]), 8, SIGNAL, emit=[1, 1, 1], cap=(False, False))
    for x, y in ((0.9, -0.3), (-0.8, 0.4)):
        trailing(geo, (m @ np.array([x, y, 1.3, 1]))[:3], (x * 0.3, -0.5, -0.4), 1.6, rng, 0.04)


def guns(model, hull):
    """Two old rail guns on stubs beside the cockpit: they stay when a wing goes."""
    for s in (1, -1):
        at = vec(s * 4.75, -0.75, 1.0)
        box(hull, (1.5, 0.34, 1.3), move(s * 4.05, -0.72, 0.6), 0.06, SECONDARY)
        box(hull, (0.66, 0.66, 2.7), move(*at), 0.09, PRIMARY if s > 0 else HOT, tone=0.4, taper=0.05)
        vent(hull, move(at[0], at[1] + 0.33, at[2]), 1.3, 0.34, 6, SECONDARY, BARE, height=0.04)
        long = 3.6 if s > 0 else 3.0
        m = look(at + (0, 0, 1.3), (s * 0.02, 0.02, 1))
        cannon(hull, m, long, 0.17, 24, 7, brake=s > 0)
        # A jacket with holes around the barrel, rails that carry the charge, clamps
        lathe(hull, [(long * 0.44, 0.17), (long * 0.45, 0.205), (long * 0.76, 0.205), (long * 0.77, 0.17), (long * 0.76, 0.16)], m, 20, SECONDARY, wear=[1, 1, 1, 1, 0], cap=(False, False), tone=0.6)
        for z in np.linspace(long * 0.49, long * 0.72, 5):
            for k in range(6):
                t = math.pi / 3 * (k + 0.5 * (int(z * 10) % 2))
                side = m @ matrix(vec(math.cos(t) * 0.204, math.sin(t) * 0.204, z), vec(-math.sin(t), math.cos(t), 0), vec(0, 0, 1), vec(math.cos(t), math.sin(t), 0))
                lathe(hull, [(-0.01, 0.034), (0.005, 0.030), (0.002, 0.024), (0.001, 0)], side, 8, codes=[BARE, RUBBER, RUBBER], wear=[0.4, 1, 0, 0], cap=(False, False))
        for x in (-0.13, 0.13):
            slab(hull, (0.05, 0.07, long * 0.46), m @ move(x, 0.20, long * 0.21), BARE)
        for z in (0.12, 0.42):
            box(hull, (0.52, 0.52, 0.10), m @ move(0, 0.02, long * z), 0.03, SECONDARY)
            for x, y in ((0.2, 0.2), (-0.2, 0.2), (0.2, -0.16), (-0.2, -0.16)):
                lathe(hull, [(0, 0.03), (0.03, 0.03), (0.036, 0.022)], m @ move(x, y + 0.02, long * z + 0.05), 6, BARE, wear=[0.5, 1, 1])
        # Belt of rounds from the hull into the breech
        belt = Curve((0, 0.35, 0.7, 1), [(s * 3.35, -0.30, 0.1), (s * 3.75, -0.36, 0.15), (s * 4.25, -0.28, 0.2), (s * 4.52, -0.44, 0.25)])(np.linspace(0, 1, 15))
        for k, p in enumerate(belt):
            way = unit(belt[min(k + 1, 14)] - belt[max(k - 1, 0)])
            link_ = look(p, (0, 0, 1), np.cross((0, 0, 1), way))
            lathe(hull, [(-0.24, 0.036), (0.10, 0.036), (0.13, 0.030), (0.24, 0.010)], link_, 9, codes=[FOIL, FOIL, HOT], wear=[1, 0.4, 0.4, 0.4])
            slab(hull, (0.095, 0.02, 0.10), link_ @ move(0, 0.036, -0.08), BARE)
        dress(hull, Plane(move(at[0], at[1] - 0.33, at[2]) @ rotate("z", 180)), 0, 0, 0.44, 1.5, 0.08, 0, (SECONDARY,), kinds=("ribs",), turn=0)
        side = Plane(matrix(at + (s * 0.33, 0, 0), vec(0, 0, 1), vec(s, 0, 0), vec(0, s, 0)))
        dress(hull, side, 0, 0.3, 0.9, 0.42, 0.06, 0, (SECONDARY,), kinds=("hatch",), turn=0)
        model.point(f"muzzle_{'r' if s > 0 else 'l'}", at + (0, 0.05, 4.9 if s > 0 else 4.3), (0, 0, 1))
        for y in (0.0, 0.16):
            hose(hull, [(s * 3.6, -0.9 - y, -0.2), (s * 4.3, -1.15 - y, 0.2), at + (0.10 * s, -0.36 - y * 0.4, 0.9)], 0.05, RUBBER, 1)


def revenant():
    model = Model("boss_revenant", fine=0.020)
    rng = np.random.default_rng(1919)
    hull = model.part("hull")
    fuselage(hull, rng)
    canopy(model, hull)
    cockpit(model, hull)
    spine(hull, rng)
    shoulders(hull, rng)
    tail(hull, rng)
    socket(hull, rng)
    turret(hull)
    guns(model, hull)
    right_wing(model, rng)
    left_wing(model, rng)
    engine(model, rng)
    claw(model, rng)
    model.point("muzzle_nose", (0, -0.3, 15.6), (0, 0, 1))
    model.point("light_soul", (0, 2.6, 5.0), UP, 14)
    model.point("smoke_hull", (0.6, 2.4, -3.0), UP)
    # Everything that breaks off turns about the place where it was joined
    model.pivot("patch_claw", (0, -2.2, 1.2))
    # ... and these about their middle, wherever a loose cable happens to end
    for part, place in (("wing_l", (-8.67, 0, -0.617)), ("wing_r", (9.888, 1.145, 2.107)), ("engine", (-0.055, 1.179, -12.631)), ("patch_wing_l", (-9.006, 0.229, -1.9)), ("patch_wing_r", (8.774, 0.407, -2.307)),
                        ("patch_engine", (0, 1.007, -10.624))):  # fmt: skip
        model.pivot(part, place)
    for part, geo in model.parts.items():
        print(f"    {part:<16}{geo.triangles():>7}")
    model.finish(ao_distance=2.6, ao_samples=64, spill=0.35)


# --- decoy ----------------------------------------------------------------------------------


def line(geo, points, radius=0.055, emit=0.6, closed=False):
    """Line of light in the picture that the decoy throws."""
    points = [vec(*p) for p in points]
    if closed:
        points.append(points[0])
    isle = Geo.new_isle()
    rings = []
    for i, p in enumerate(points):
        d = unit(points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)])
        side = unit(np.cross(d, (0.12, 1, 0.21)))
        up = np.cross(d, side)
        rings.append(geo.verts([p + side * math.cos(t) * radius + up * math.sin(t) * radius for t in (0.5, 2.6, 4.7)], 0, emit))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, STRIP, isle)
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[-1], HIDDEN, isle)


def picture(geo):
    """The Revenant drawn in light: cuts through his hull, and the edges of everything he slashes with."""
    for z in np.linspace(14.4, -9.0, 13):
        line(geo, BODY.points(np.full(12, z), np.arange(12.0)), 0.045, 0.45, True)
    for b in (0, 3, 8, 11):
        line(geo, [BODY.points(np.array([z]), np.array([float(b)]))[0] for z in np.linspace(15.2, -9.2, 9)], 0.05, 0.6)
    for z in (8.4, 6.2, 4.0):
        line(geo, CANOPY.points(np.full(5, z), np.array([5.0, 6.0, 7.0, 8.0, 10.0]))[:4], 0.04, 0.8)
    for foil, last, torn in ((WING, 3.0, 0), (BORROWED, 2.6, 1)):
        spans = np.linspace(0, last, 6)
        for b in (0.0, 1.0):
            line(geo, foil.top.points(spans, np.full(6, b)), 0.06, 0.8)
        for a in np.linspace(0.3, last, 5 - torn):
            line(geo, foil.top.points(np.full(3, a), np.array([0.0, 0.4, 1.0])), 0.04, 0.4)
            line(geo, foil.bottom.points(np.full(3, a), np.array([0.0, 0.4, 1.0])), 0.04, 0.3)
    line(geo, [(8.55, 0.50, 0.2), (9.15, 0.44, 4.2), (9.10, 0.36, 8.2), (8.2, 0.26, 12.0), (6.7, 0.16, 14.9), (8.8, 0.26, 11.6), (9.75, 0.36, 8.0), (9.8, 0.44, 4.0), (9.2, 0.5, 0.2)], 0.07, 1.0)
    line(geo, [(-7.7, 0, 0.6), (-7.4, 0, 9.0), (-8.0, 0, 11.2), (-8.6, 0, 9.8), (-8.9, 0, 0.6)], 0.07, 1.0)
    for x, tip in ((1.35, (3.05, 5.75)), (-1.35, (-2.2, 3.9))):
        line(geo, [(x, 2.1, -2.6), (*tip, -8.4), (*tip, -10.6), (x, 2.1, -8.4)], 0.05, 0.7)
    for z, r in ((-8.2, 2.6), (-10.4, 3.2), (-13.0, 3.1), (-16.6, 2.2)):
        line(geo, [(math.cos(t) * r, 1 + math.sin(t) * r, z) for t in np.linspace(0, 2 * math.pi, 13)[:-1]], 0.05, 0.6, True)
    for angle in (35, 145, 270):
        t = math.radians(angle)
        c, d = math.cos(t), math.sin(t)
        line(geo, [(0, -2.6, 1.2), (0, -5.0, 0.2), (c * 1.1, -5 + d * 1.1, 5.3), (c * 2.2, -5 + d * 2.2, 7.2), (c * 1.9, -5 + d * 1.9, 9.3), (c * 0.4, -5 + d * 0.4, 11.3)], 0.05, 0.6)


def decoy():
    """A projector out of some briefing room, bent, wired to a battery, in a cage of old ribs."""
    model = Model("revenant_decoy", fine=0.014)
    geo = model.part("hull")
    rng = np.random.default_rng(66)
    up = look((0, 0, 0), UP, (0, 0, 1))
    # Emitter: a stack of glass discs between two bells, leaning on its broken mount
    lean = up @ rotate("x", 9) @ rotate("y", 7)
    lathe(geo, [(-1.9, 0.5), (-1.7, 1.1), (-1.2, 1.25), (-1.05, 1.0), (-0.8, 0.85)], lean, 16, codes=[SECONDARY, PRIMARY, BARE, SECONDARY], wear=[0, 0.8, 1, 1, 0], cap=(True, True))
    lathe(geo, [(1.9, 0.4), (1.7, 0.95), (1.2, 1.15), (1.05, 0.95), (0.8, 0.8)], lean, 16, codes=[SECONDARY, ACCENT, BARE, SECONDARY], wear=[0, 0.8, 1, 1, 0], cap=(True, True))
    light = model.part("lens")
    soul(light, lean, 0.80, 16, 1.0, (1, 1), 1.05, STRIP)
    for z in (-0.55, 0.0, 0.55):
        lathe(geo, [(z - 0.05, 0.86), (z - 0.04, 1.02), (z + 0.04, 1.02), (z + 0.05, 0.86)], lean, 18, BARE, wear=[0, 1, 1, 0], cap=(False, False))
    for k in range(4):
        t = math.pi / 2 * k + 0.4
        pipe(geo, [(lean @ np.array([math.cos(t) * 1.0, math.sin(t) * 1.0, z, 1]))[:3] for z in (-1.15, 1.15)], 0.07, 5, SECONDARY)
    # Cage: five ribs of a dead ship, one of them snapped, two hoops
    for k in range(5):
        t = 2 * math.pi * (k + float(rng.uniform(-0.12, 0.12))) / 5
        out = vec(math.cos(t), 0, math.sin(t))
        points = [out * 0.5 + (0, -3.3, 0), out * 2.2 + (0, -2.7, 0), out * 3.35 + (0, -1.0, 0), out * 3.45 + (0, 0.9, 0), out * 2.3 + (0, 2.7, 0), out * 0.4 + (0, 3.4, 0)]
        if k == 2:
            points = [*points[:4], out * 3.9 + (0.2, 1.9, 0.3), out * 4.4 + (0.5, 2.5, 0.2)]
        bone = Sweep([(p, 0.20 if i < 5 else 0.09, 0.13) for i, p in enumerate(points)], up=out, keel=0.6)
        isle = Geo.new_isle()
        rings = [geo.verts(bone.ring(float(a), 6), 0.5) for a in np.linspace(0, 1, 11)]
        for i, (one, two) in enumerate(zip(rings, rings[1:])):
            geo.strip(one, two, ACCENT if k == 4 and i in (4, 5) else PRIMARY, isle, 0.3 + 0.1 * k)
        geo.face(rings[0], BARE, isle)
        geo.face(rings[-1], BARE, isle)
        if k != 2:
            lashing(geo, look(points[1], points[2] - points[1], out), 0.2, 0.3, 0.9, 3, 0.05, RUBBER, per_turn=8)
    for y, r in ((-1.7, 2.95), (1.65, 3.05)):
        lathe(geo, [(y - 0.12, r), (y - 0.12, r + 0.16), (y + 0.12, r + 0.16), (y + 0.12, r), (y - 0.12, r)], up @ rotate("x", 3), 20, codes=[SECONDARY, BARE, SECONDARY, SECONDARY], wear=[0.6, 1, 1, 0.6, 0.6], cap=(False, False))
    # What feeds it: a battery and a knot of sinew that has found it
    box(geo, (1.3, 0.8, 1.7), move(1.0, -2.6, 0.5) @ rotate("y", 20) @ rotate("z", 14), 0.08, ACCENT, tone=0.3)
    box(geo, (0.7, 0.6, 1.0), move(-0.9, -2.7, -0.6) @ rotate("y", -30), 0.06, SECONDARY)
    for path in ([(1.2, -2.2, 0.9), (1.6, -1.4, 0.7), (1.0, -1.2, 0.2)], [(-0.9, -2.4, -0.7), (-1.5, -1.0, -0.4), (-1.0, 1.2, -0.2), (-0.4, 1.9, 0)], [(0.6, 3.1, 0.4), (1.3, 2.4, 0.6), (0.9, 1.5, 0.3)]):
        rope = sinew(geo, path, 0.13, rng)
        vein(geo, rope, 0.25, width=0.08, emit=1.0)
    trailing(geo, (0.5, -3.1, -0.4), (0.1, -0.5, -1), 3.0, rng, 0.05)
    trailing(geo, (-0.6, -3.1, 0.2), (-0.3, -0.6, -1), 2.2, rng, 0.05)
    ghost = model.part("ghost")
    picture(ghost)
    model.pivot("ghost", (0, 0, 0))
    model.pivot("lens", (0, 0, 0))
    model.point("light_lens", (0, 0, 0), UP, 40)
    for part, part_geo in model.parts.items():
        print(f"    {part:<16}{part_geo.triangles():>7}")
    model.finish(ao_distance=1.6, ao_samples=64, spill=0.4)


MODELS = {"boss_revenant": revenant, "revenant_decoy": decoy}
if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
    for name in wanted:
        MODELS[name]()
