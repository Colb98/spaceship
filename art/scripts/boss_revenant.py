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
from alienkit import Sweep  # noqa: E402
from fighterkit import cannon  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, DECAL_LIGHT, FOIL, HEART, HIDDEN, HOT, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL, SINEW, STRIP,
    Foil, Geo, Loft, Model, Plane, Tube, bolt, box, decal, lathe, light_strip, look, matrix, move, pipe, plate, port, prism, rotate, seam, skin, slab, unit, vec, vent,
)  # fmt: skip
from wreckkit import (  # noqa: E402
    Detail, armour, bed, foil_body, foil_plate, foil_rib, foil_spar, girder, lashing, nozzle, patch, shade, sheet, sinew, soul, strap, stump, tatter, tear, threads, trailing, vein,
)  # fmt: skip

UP = (0, 1, 0)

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
        decal(hull, BODY, 11.55, facet, 0.9, 0.55, "01", DECAL_DARK, turn=turn, lift=0.10, steps=(2, 1))
    decal(hull, BODY, 4.7, 1.5, 1.7, 0.85, "notes_a", DECAL_DARK, turn=90, lift=0.095, steps=(4, 1))
    decal(hull, BODY, 7.4, 1.5, 0.62, 0.62, "emblem", DECAL_ACCENT, turn=90, lift=0.095, trim=(0.25, 0, 0.75, 1), steps=(2, 1))
    for i in range(4):  # his score, four rows of it
        decal(hull, BODY, 2.3, 1.18 + i * 0.21, 1.9, 0.22, "dashes", DECAL_ACCENT if i else DECAL_DARK, turn=90, lift=0.095, steps=(3, 1))
    decal(hull, BODY, 0.0, 4.5, 1.2, 0.5, "danger", DECAL_LIGHT, turn=90, lift=0.095, steps=(2, 1))
    vent(hull, BODY.frame(-7.6, 0.5, 0.08), 1.7, 0.42, 9, SECONDARY, SECONDARY)
    port(hull, BODY.frame(9.4, 4.4, 0.06), 0.17, BARE, inner=MACHINERY, sides=12)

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


def canopy(model, hull):
    """Gold frame, cracked panes, and nobody behind them but the light."""
    frame, glass = model.part("canopy"), model.glass_part("canopy")
    skin(glass, CANOPY, 0.0, 10, 0, z=(2.75, 9.5), sub=3)

    def hoop(z0, z1, height, code, lean, reach=2.9):
        plate(frame, CANOPY, [(z0 + lean, -1 - reach), (z0, -1), (z0, 0), (z0 + lean, reach), (z1 + lean, reach), (z1, 0), (z1, -1), (z1 + lean, -1 - reach)],
              [(0, -0.05, 0), (0, height - 0.02, 0.8), (0.02, height, 1)], code, db=0.34, tone=0.55)  # fmt: skip

    hoop(7.75, 7.55, 0.06, FOIL, -0.6)
    hoop(5.4, 5.22, 0.055, FOIL, 0.1)
    hoop(3.1, 2.7, 0.10, PRIMARY, 0.0)
    for s in (0, 1):  # sills, and the bow of the windscreen
        side = Geo()
        plate(side, CANOPY, [(9.6, 2.35), (7.4, 2.55), (2.7, 2.55), (2.7, 3.0), (9.6, 3.0)], [(0, -0.05, 0), (0, 0.05, 0.8), (0.02, 0.07, 1)], FOIL, da=0.9, tone=0.45)
        frame.add(side.mirrored() if s else side)
    plate(frame, CANOPY, [(9.6, 6.86), (5.4, 6.94), (5.4, 7.06), (9.6, 7.14)], [(0, -0.04, 0), (0, 0.03, 0.8), (0.012, 0.045, 1)], FOIL, da=0.8, tone=0.6)

    # Behind the glass: seat, harness, and the light that sits where a pilot should be
    box(hull, (1.7, 0.16, 5.0), move(0, 1.12, 5.3), 0.03, RUBBER)
    box(hull, (0.86, 1.15, 0.2), move(0, 1.66, 3.5) @ rotate("x", -14), 0.05, RUBBER)
    box(hull, (0.5, 0.30, 0.16), move(0, 2.14, 3.32) @ rotate("x", -14), 0.05, SECONDARY)
    pale = model.part("soul")
    soul(pale, look((0, 1.52, 4.05), (0, 1, -0.2), (0, 0, 1)), 0.44, 14, 1.0, (1.0, 0.66), 1.05)
    soul(pale, look((0, 2.12, 3.98), (0, 1, 0.1), (0, 0, 1)), 0.20, 12, 0.9, (0.88, 1.0), 1.25)
    for x in (0.4, -0.4):  # arms, down to the stick and the throttle
        arm = Sweep([((x, 1.78, 3.98), 0.13, 0.12), ((x * 1.25, 1.42, 4.6), 0.11, 0.10), ((x * 0.8, 1.40, 5.5), 0.06, 0.06), ((x * 0.7, 1.44, 5.9), 0.015, 0.015)], keel=1.0)
        isle = Geo.new_isle()
        rings = [pale.verts(arm.ring(float(a), 6), 0, 0.8) for a in np.linspace(0, 1, 6)]
        for one, two in zip(rings, rings[1:]):
            pale.strip(one, two, HEART, isle)
        pale.face(rings[0], HIDDEN, isle)
        pale.face(rings[-1], HIDDEN, isle)
    threads(pale, (0, 1.5, 5.6), (0, 1.36, 8.2), (0.42, 0.14), 4, np.random.default_rng(3), 0.016, 0.7, bow=1.3)
    box(hull, (1.36, 0.5, 0.2), move(0, 1.52, 6.7) @ rotate("x", 24), 0.04, RUBBER)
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
                for z in np.linspace(z0 - 0.05, z1 + 0.05, max(3, round((z0 - z1) / 0.55))):
                    bs = np.linspace(facet + 0.03, facet + 0.97, 3)
                    girder(geo, *loft.at(np.full(3, z), bs), 0.11, 0.12, inset * 0.5, SECONDARY)
                continue
            plate(geo, loft, [(z0, facet), (z0, facet + 1), (z1, facet + 1), (z1, facet)], sheet(height * float(rng.uniform(0.8, 1.3)), -inset * 1.05, 0.022, gap), code, da=1.3, db=0.5, tone=shade(rng))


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
        decal(hull, fin.top if side > 0 else fin.bottom, 0.5, 0.45, 1.9, 0.95, "01", DECAL_DARK, turn=0, lift=0.075, steps=(3, 1))
    a, b = fin.top.points(np.array([0.2, 1.9]), np.array([1.0, 1.0]))
    trail = Plane(matrix((a + b) / 2, unit(np.cross(unit(b - a), vec(0, 0, -1))), vec(0, 0, -1), unit(b - a)))
    long = float(np.linalg.norm(b - a))
    light_strip(hull, trail, -long / 2, long / 2, -0.05, 0.05, height=0.05, frame=0.012, emit=0.7)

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
    lathe(hull, [(-0.4, 1.30), (0.1, 1.75), (0.25, 1.75), (0.3, 1.5), (0.1, 1.3), (-0.1, 1.05), (-0.1, 0)], m, 20, codes=[SECONDARY, BARE, SECONDARY, RUBBER, MACHINERY, MACHINERY], wear=[0, 1, 1, 0.6, 0, 0, 0], cap=(False, False), squash=(1.0, 0.86))
    for k in range(9):
        t = 2 * math.pi * k / 9 + 0.2
        c, s = math.cos(t), math.sin(t)
        long = float(rng.uniform(0.35, 1.1))
        slab(hull, (0.16, 0.10, long), m @ matrix(vec(c * 1.55, s * 1.34, 0.2 + long / 2), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1)) @ rotate("x", float(rng.uniform(-14, 14))), BARE, 0.3)
    soul(hull, m @ move(0, 0, -0.1), 0.78, 14, 1.0, (1, 0.86), 0.55)
    for x, y in ((0.7, 0.5), (-0.8, 0.2), (0.3, -0.7), (-0.4, 0.8)):
        points = [(x, y, 0), (x * 1.2, y * 1.1, 0.5), (x * 1.3 + rng.normal(0, 0.2), y * 1.2 - 0.3, 1.0)]
        pipe(hull, [(m @ np.array([*p, 1]))[:3] for p in points], 0.07, 5, RUBBER, smooth=1)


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
    decal(geo, WING.top, 0.76, 0.57, 1.7, 1.0, "01", DECAL_DARK, turn=90, lift=0.075, steps=(2, 3))
    decal(geo, WING.top, 0.80, 0.26, 1.15, 1.15, "emblem", DECAL_ACCENT, turn=90, lift=0.075, trim=(0.25, 0, 0.75, 1), steps=(2, 2))
    decal(geo, WING.top, 1.24, 0.24, 0.9, 0.42, "no_step", DECAL_DARK, turn=90, lift=0.07)
    decal(geo, WING.top, 0.30, 0.22, 1.2, 0.5, "notes_b", DECAL_DARK, turn=90, lift=0.075)
    patch(geo, WING.top, 2.24, 0.40, 1.1, 1.0, 12, HOT, rng, 0.10, da=0.3, db=0.3)
    # Holes of old shots through the outer panel, with the ribs behind them
    for a, b, r in ((1.30, 0.52, 0.20), (1.86, 0.46, 0.15), (0.24, 0.62, 0.17)):
        port(geo, WING.top.frame(a, b, 0.05), r, HOT, inner=RUBBER, depth=0.16, height=0.03, sides=9)
    # Winglets
    for up, long, chord in ((1, 1.7, 1.5), (-1, 1.0, 1.1)):
        foot = vec(16.55, 1.5 + up * 0.02, -8.3)
        fin = Foil([(foot, foot + (0, 0, -1.9), 0.14), (foot + (0.25, up * long, -1.5), foot + (0.25, up * long, -1.5 - chord * 0.6), 0.06)], up=(1, 0, 0))
        foil_body(geo, fin, 0, 1, 2, PRIMARY if up > 0 else SECONDARY)
    lathe(geo, [(0, 0.07), (0.1, 0.06), (0.14, 0)], look((16.8, 1.52, -10.3), (0, 0, -1)), 8, LAMP, emit=[1, 1, 1], cap=(False, False))
    # Sinew that has crept from the hull into its root
    for path, r in (([(3.2, 0.9, 1.6), (4.1, 0.95, 1.2), (5.0, 0.55, 0.6), (6.0, 0.48, 0.5)], 0.14), ([(3.0, 1.0, -3.6), (4.0, 0.85, -3.3), (5.1, 0.50, -3.6)], 0.17), ([(3.1, -0.6, -0.5), (4.1, -0.7, -0.8), (5.3, -0.40, -0.9)], 0.18)):
        rope = sinew(geo, path, r, rng)
        vein(geo, rope, 0.28 if path[0][1] > 0 else 0.75, emit=0.8, width=0.07)

    # The scythe: his blade for the slash, long as the ship and still sharp
    base = vec(8.4, 0.52, 0.4)
    scythe(geo, [(8.55, 0.50, 0.2), (9.15, 0.44, 4.2), (9.10, 0.36, 8.2), (8.2, 0.26, 12.0), (6.7, 0.16, 14.9)], [0.95, 1.0, 0.86, 0.60, 0.05], 1)
    mount(geo, base, PRIMARY)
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


def scythe(geo, path, wide, inner):
    """Curved blade. `wide` is its width along the path, `inner` the side (sign of x) of the back."""
    ts = np.linspace(0, 1, 15)
    centre = Sweep([(p, w, 0.1) for p, w in zip(path, wide)], up=UP, keel=1.0)
    points = centre.centre(ts)
    _, side, _ = centre.axes(ts)
    side = side * np.sign(side[:, 0:1] * vec(*path[0])[0]) * inner  # outwards
    w = np.interp(ts, centre.t, wide)
    isle = Geo.new_isle()
    rows = []
    for p, s, k in zip(points, side, w):
        thick = 0.13 * (0.4 + 0.6 * k)
        edge = k * 0.62
        rows.append([p + s * edge, p + s * k * 0.10 + (0, thick, 0), p - s * k * 0.36 + (0, thick, 0), p - s * k * 0.44, p - s * k * 0.36 - (0, thick, 0), p + s * k * 0.10 - (0, thick, 0)])
    wear = (1.0, 0.7, 0.2, 0.6, 0.2, 0.7)
    rings = [[geo.vert(q, v) for q, v in zip(row, wear)] for row in rows]
    for one, two in zip(rings, rings[1:]):
        for j in range(6):
            geo.face((one[j], one[(j + 1) % 6], two[(j + 1) % 6], two[j]), BARE if j in (0, 5) else SECONDARY, isle, 0.75 if j in (0, 5) else 0.4)
    geo.face(rings[0], SECONDARY, isle)
    geo.face(rings[-1], BARE, isle)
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
    surface = BORROWED.top
    decal(geo, surface, 0.50, 0.33, 2.8, 1.5, "rescue", DECAL_LIGHT, turn=-90, lift=0.115, steps=(3, 3))
    decal(geo, surface, 1.28, 0.33, 1.5, 1.5, "05", DECAL_LIGHT, turn=-90, lift=0.115, steps=(2, 2))
    decal(geo, BORROWED.bottom, 0.5, 0.64, 2.6, 1.2, "05", DECAL_LIGHT, turn=90, lift=0.115, steps=(3, 2))
    patch(geo, surface, 1.10, 0.62, 1.5, 1.5, -13, PRIMARY, rng, 0.14, da=0.3, db=0.3)
    patch(geo, surface, 0.80, 0.24, 1.2, 1.4, 19, BARE, rng, 0.14, da=0.3, db=0.3)

    # Its own little engine, long dead
    pod = move(-10.9, -1.0, -3.4)
    lathe(geo, [(-2.6, 0.62), (-2.4, 0.80), (0.9, 0.86), (1.9, 0.74), (2.2, 0.60), (2.2, 0.48), (1.2, 0.42), (1.2, 0)], pod, 16, codes=[SECONDARY, ACCENT, PRIMARY, SECONDARY, BARE, RUBBER, MACHINERY], wear=[0, 1, 0.4, 0.6, 1, 1, 0, 0], tone=0.35)
    lathe(geo, [(-2.5, 0.62), (-3.4, 0.72), (-3.5, 0.66), (-2.6, 0.42), (-2.6, 0)], pod, 16, codes=[HOT, BARE, HOT, RUBBER], wear=[0, 1, 1, 0, 0], cap=(False, False), tone=0.7)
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
    decal(geo, shape, 4.35, 60, 1.7, 0.85, "danger", DECAL_DARK, turn=180, lift=0.13, steps=(3, 1))
    patch(geo, shape, 2.2, 128, 1.7, 1.3, 14, FOIL, rng, 0.18, da=0.5, db=10)
    patch(geo, shape, 4.5, 212, 1.8, 1.4, -10, BARE, rng, 0.18, da=0.5, db=10)
    for angle, code in ((100, SECONDARY), (330, HOT), (240, SECONDARY)):  # pumps outside
        pod = shape.frame(2.6, angle, 0.1)
        box(geo, (0.9, 0.55, 2.4), pod @ move(0, 0.2, 0), 0.09, code)
        pipe(geo, [(pod @ np.array([0.2, 0.3, 1.1, 1]))[:3], (pod @ np.array([0.2, 0.42, 1.8, 1]))[:3], (pod @ np.array([0.25, 0.12, 2.8, 1]))[:3]], 0.10, 7, BARE, smooth=1)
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


def claw(model, rng):
    """Grab of a salvage tug on a folding arm. It never lets go of the last thing it has taken."""
    geo = model.part("claw")
    base = look((0, -2.0, 1.2), (0, -1, 0), (0, 0, 1))
    lathe(geo, [(-0.3, 1.0), (0.1, 1.15), (0.3, 1.15), (0.45, 0.9), (0.9, 0.8)], base, 18, codes=[SECONDARY, BARE, SECONDARY, HOT], wear=[0, 1, 1, 0.6, 0.3])
    joints = [vec(0, -2.9, 1.2), vec(0, -5.1, -0.1), vec(0, -5.0, 4.5)]
    for (p, q), w, h, code in zip(zip(joints, joints[1:]), (0.62, 0.55), (0.50, 0.55), (PRIMARY, ACCENT)):
        d = q - p
        long = float(np.linalg.norm(d))
        beam = look((p + q) / 2, d, (1, 0, 0))
        for x in (0.46, -0.46):  # two cheeks with a ram between them
            prism(geo, [(-long / 2 - 0.3, -h * 0.7), (long / 2 + 0.3, -h * 0.55), (long / 2 + 0.3, h * 0.55), (0, h), (-long / 2 - 0.3, h * 0.7)], 0.24, beam @ move(0, x * w / 0.55, 0), 0.05, code, tone=0.4)
        slab(geo, (0.34, 0.5, long * 0.8), beam, MACHINERY)
        lathe(geo, [(-long * 0.42, 0.20), (long * 0.05, 0.20), (long * 0.06, 0.12), (long * 0.42, 0.12)], beam @ move(0.28, 0, 0), 8, codes=[SECONDARY, SECONDARY, BARE], wear=[1, 1, 0, 0])
    for p, r in zip(joints, (0.66, 0.74, 0.62)):
        lathe(geo, [(-0.86, r * 0.7), (-0.80, r), (-0.56, r), (-0.5, r * 0.8), (0.5, r * 0.8), (0.56, r), (0.80, r), (0.86, r * 0.7)], look(p, (1, 0, 0)), 14, codes=[BARE, SECONDARY, BARE, HOT, BARE, SECONDARY, BARE], wear=[0.6, 1, 1, 0, 0, 1, 1, 0.6])
    palm = look((0, -5.0, 4.6), (0, 0, 1))
    lathe(geo, [(-0.3, 0.6), (0.1, 1.15), (0.7, 1.35), (1.0, 1.30), (1.1, 1.0), (0.8, 0.8), (0.8, 0)], palm, 14, codes=[SECONDARY, SECONDARY, BARE, SECONDARY, RUBBER, MACHINERY], wear=[0, 0.6, 1, 1, 0.5, 0, 0])

    def finger(target, angle):
        t = math.radians(angle)
        out = vec(math.cos(t), math.sin(t), 0)
        side = vec(-out[1], out[0], 0)
        at = vec(0, -5.0, 0)
        joints = [at + out * 1.10 + (0, 0, 5.3), at + out * 2.25 + (0, 0, 7.2), at + out * 1.95 + (0, 0, 9.3), at + out * 0.42 + (0, 0, 11.3)]
        sizes = ((0.40, 0.36), (0.36, 0.34), (0.26, 0.28), (0.05, 0.05))
        for i, (p, q) in enumerate(zip(joints, joints[1:])):
            d = q - p
            long = float(np.linalg.norm(d))
            (w0, h0), (w1, h1) = sizes[i], sizes[i + 1]
            bone = look(p, d, out)
            loft = Loft([(0, [(w0 * 0.6, h0), (w0, h0 * 0.5), (w0, -h0 * 0.6), (w0 * 0.6, -h0)]), (long, [(w1 * 0.6, h1), (w1, h1 * 0.5), (w1, -h1 * 0.6), (w1 * 0.6, -h1)])], m=bone)
            skin(target, loft, 0, 2, BARE if i == 2 else SECONDARY, tone=0.35 + 0.2 * i)
            if i < 2:  # armour on the back of each joint
                shell = Plane(bone @ move(0, max(h0, h1), long / 2))
                plate(target, shell, [(-long * 0.44, -w0 * 0.9), (long * 0.40, -w1 * 0.9), (long * 0.46, 0), (long * 0.40, w1 * 0.9), (-long * 0.44, w0 * 0.9)], [(0, -0.3, 0), (0, 0.07, 0.8), (0.04, 0.11, 1)], (ACCENT, PRIMARY)[i], tone=shade(rng))
                lathe(target, [(-w1 * 1.25, h1 * 0.7), (-w1 * 1.2, h1 * 1.05), (w1 * 1.2, h1 * 1.05), (w1 * 1.25, h1 * 0.7)], look(q, side), 10, codes=[BARE, HOT, BARE], wear=[0.6, 1, 1, 0.6])
        pipe(target, [joints[0] + out * 0.2, joints[0] + out * 0.9 + (0, 0, 1.2), joints[1] + out * 0.35 + (0, 0, 0.6)], 0.09, 6, RUBBER, smooth=1)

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
    model.point("smoke_claw", (0, -3.0, 2.0), (0, -1, 0.2))
    fix = model.part("patch_claw")
    arm = Plane(look((0, -4.5, 2.1), (0, 0.02, 1), UP))
    patch(fix, arm, 0, 0, 1.5, 2.6, 7, PRIMARY, rng, 0.12, rivets=4, size=0.06)
    lashing(fix, look((0, -5.05, 0.6), (0, 0.02, 1), UP), 0.95, 0, 3.0, 6, 0.10, SINEW, per_turn=12, squash=(1.0, 0.9), rng=rng)


def loot(geo, rng):
    """Half a cockpit of some other ship, crushed. Its lamp still asks for help."""
    m = move(0, -4.9, 8.0) @ rotate("y", 24) @ rotate("x", -18) @ rotate("z", 12)
    crate = Loft([(-1.5, [(0.7, 0.9), (1.1, 0.5), (1.0, -0.6), (0.6, -0.9)]), (0.0, [(0.9, 1.15), (1.35, 0.6), (1.25, -0.6), (0.7, -1.0)]), (1.5, [(0.5, 0.7), (0.9, 0.4), (0.8, -0.4), (0.4, -0.7)])], m=m, bulge=0.04)
    Detail.coarse = True
    armour(geo, crate, [seam(z, [0, 0.1, 0.1, 0]) for z in (1.4, 0.4, -0.6, -1.45)], range(8), lambda bay, f: None if (bay * 3 + f) % 5 == 0 else {"code": (PRIMARY, SECONDARY, PRIMARY, ACCENT)[(bay + f) % 4], "tear": {2: (3, 0.25, 0)} if f % 3 == 0 else None, "curl": 0.12}, rng, inset=0.16, height=0.05, da=3.0, frame=(0.12, 0.09))  # fmt: skip
    Detail.coarse = False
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
        cannon(hull, look(at + (0, 0, 1.3), (s * 0.02, 0.02, 1)), 3.6 if s > 0 else 3.0, 0.17, 10, 5, brake=s > 0)
        model.point(f"muzzle_{'r' if s > 0 else 'l'}", at + (0, 0.05, 4.9 if s > 0 else 4.3), (0, 0, 1))
        pipe(hull, [(s * 3.6, -0.9, -0.2), (s * 4.3, -1.15, 0.2), at + (0, -0.36, 0.9)], 0.07, 6, RUBBER, smooth=1)


def revenant():
    model = Model("boss_revenant")
    rng = np.random.default_rng(1919)
    hull = model.part("hull")
    fuselage(hull, rng)
    canopy(model, hull)
    spine(hull, rng)
    shoulders(hull, rng)
    tail(hull, rng)
    socket(hull, rng)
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
    model = Model("revenant_decoy")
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
