"""Builds what flies and lies about in the Iron Graveyard, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/grave_wrecks.py [-- name ...]

`alien_husk`, a line fighter of the old fleet in five pieces that a violet light flies in formation,
`prop_scrap_heap`, the same fighter lying still among plates of larger ships, and `alien_scavenger`,
the magpie that steals from both.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, core, eye, maw, rib, shells  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, FOIL, HORN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, SIGNAL, SINEW, Foil, Geo, Loft, Model,
    Tube, box, decal, lathe, look, move, pipe, plate, port, rotate, seam, slab, vec,
)  # fmt: skip
from wreckkit import (  # noqa: E402
    Detail, armour, bed, foil_body, foil_plate, foil_rib, foil_spar, girder, lashing, nozzle, patch, shade, sheet, sinew, soul, strap, tatter, tear, threads, trailing, vein,
)  # fmt: skip

UP = (0, 1, 0)

# --- the line fighter -----------------------------------------------------------------------

# Blunt and honest, built in thousands: a barrel with guns in its nose, straight wings, one engine.
FIGHTER = Loft(
    [
        (8.1, [(0.30, 0.34), (0.62, 0.22), (0.84, -0.02), (0.90, -0.26), (0.62, -0.54), (0.28, -0.66)]),
        (6.9, [(0.46, 0.68), (0.98, 0.48), (1.24, 0.08), (1.32, -0.30), (0.94, -0.84), (0.44, -1.04)]),
        (4.4, [(0.56, 1.02), (1.18, 0.78), (1.50, 0.22), (1.58, -0.30), (1.16, -1.10), (0.54, -1.36)]),
        (1.4, [(0.62, 1.26), (1.30, 0.98), (1.66, 0.32), (1.70, -0.30), (1.26, -1.20), (0.58, -1.50)]),
        (-2.2, [(0.58, 1.28), (1.24, 0.98), (1.58, 0.36), (1.60, -0.24), (1.20, -1.08), (0.54, -1.36)]),
        (-5.0, [(0.52, 1.12), (1.08, 0.88), (1.36, 0.36), (1.38, -0.14), (1.04, -0.86), (0.48, -1.08)]),
        (-6.4, [(0.46, 0.94), (0.94, 0.74), (1.16, 0.32), (1.18, -0.08), (0.90, -0.66), (0.42, -0.84)]),
    ],
    bulge=[0.05, 0.05, 0.02, 0.0, 0.02, 0.03],
)
COCKPIT = Loft(
    [
        (7.0, [(0.06, 0.66), (0.16, 0.62), (0.24, 0.54), (0.28, 0.44)]), (6.2, [(0.22, 1.12), (0.44, 1.00), (0.56, 0.80), (0.60, 0.58)]), (5.0, [(0.28, 1.62), (0.58, 1.44), (0.72, 1.14), (0.76, 0.76)]),
        (3.6, [(0.28, 1.78), (0.58, 1.60), (0.74, 1.28), (0.78, 0.90)]), (2.7, [(0.26, 1.70), (0.54, 1.52), (0.70, 1.24), (0.76, 0.94)]),
    ],
    bulge=[0.09, 0.09, 0.05, 0.0, 0.09],
)  # fmt: skip
SLANT = [0.0, 0.05, 0.14, 0.24, 0.12, 0.0]
WING = Foil([((1.55, -0.12, 0.9), (1.55, -0.12, -3.4), 0.52), ((4.4, 0.0, 0.1), (4.4, 0.0, -3.5), 0.36), ((7.3, 0.14, -1.1), (7.3, 0.14, -3.3), 0.18)])


def nose(rng, number="07"):
    """Guns, and a cockpit without glass."""
    geo = Geo()
    lines = [seam(z, SLANT, k) for z, k in ((7.9, -0.5), (6.7, -0.8), (5.0, -1.0), (3.1, -1.0))]

    def pick(bay, facet):
        k = facet if facet < 6 else 10 - facet
        if facet == 11:
            return None if bay else RUBBER
        if facet == 5:
            return SECONDARY
        if (bay, facet) in ((1, 9), (2, 3)):
            return None
        code = PRIMARY if k < 3 else SECONDARY
        if bay == 1 and k in (0, 1):
            code = ACCENT
        if bay == 2:  # the end that broke off
            return {"code": code, "tear": {2: (4, 0.55, 0)}, "curl": 0.10 if k < 3 else 0}
        return code

    armour(geo, FIGHTER, lines, range(12), pick, rng, inset=0.18, height=0.05, da=1.6, frame=(0.11, 0.11), ends=(3.5, 7.9))
    face = look((0, -0.16, 8.05), (0, 0, 1))
    lathe(geo, [(-0.4, 0.62), (0.10, 0.66), (0.18, 0.60), (0.18, 0.46), (0.02, 0.42), (0.02, 0)], face, 14, codes=[SECONDARY, BARE, SECONDARY, RUBBER, MACHINERY], wear=[0, 1, 1, 0.4, 0, 0], cap=(False, False), squash=(1.22, 0.78))
    for x, y in ((0.32, 0.12), (-0.32, 0.12), (0.24, -0.18), (-0.24, -0.18)):
        long = 0.75 if (x, y) != (-0.32, 0.12) else 0.35  # one barrel is gone
        lathe(geo, [(0, 0.085), (long, 0.075), (long, 0.05), (long - 0.2, 0.045)], face @ move(x, y, 0), 7, codes=[BARE, BARE, RUBBER], wear=[0.2, 1, 1, 0])
    # Frame of the canopy. Two shards of glass are all that is left of the panes.
    for z0, z1, lean, code in ((5.25, 5.10, 0.08, BARE), (6.25, 6.10, -0.35, BARE), (3.0, 2.72, 0.0, PRIMARY)):
        reach = 2.9
        plate(geo, COCKPIT, [(z0 + lean, -1 - reach), (z0, -1), (z0, 0), (z0 + lean, reach), (z1 + lean, reach), (z1, 0), (z1, -1), (z1 + lean, -1 - reach)], [(0, -0.05, 0), (0, 0.03, 0.8), (0.015, 0.045, 1)], code, db=0.5, tone=0.4)
    for b in (0.1, 6.9):
        plate(geo, COCKPIT, [(6.9, b - 0.09), (6.9, b + 0.09), (2.8, b + 0.09), (2.8, b - 0.09)], [(0, -0.04, 0), (0, 0.03, 1)], BARE, da=1.0, tone=0.4)
    for facet in (2.55, 3.95):
        plate(geo, COCKPIT, [(6.9, facet), (6.9, facet + 0.5), (2.75, facet + 0.5), (2.75, facet)], [(0, -0.05, 0), (0, 0.04, 0.9)], SECONDARY, da=1.0)
    for outline in ([(6.0, 0.2), (5.35, 0.3), (5.3, 1.7), (5.6, 1.2)], [(5.0, 5.3), (3.9, 5.1), (3.1, 5.2), (3.05, 6.1), (3.9, 5.8)]):
        plate(geo, COCKPIT, outline, [(0, -0.02, 0), (0, 0.0, 0.4)], LENS, da=0.8, db=0.5)
    box(geo, (1.15, 0.12, 3.6), move(0, 0.62, 4.7), 0.02, RUBBER)
    box(geo, (0.6, 0.85, 0.16), move(0, 1.02, 3.3) @ rotate("x", -14), 0.04, RUBBER)
    box(geo, (0.9, 0.34, 0.14), move(0, 0.92, 5.7) @ rotate("x", 24), 0.03, RUBBER)
    pipe(geo, [(0.22, 1.2, 3.42), (0.2, 1.0, 3.9), (0.35, 0.75, 4.1)], 0.035, 4, ACCENT, smooth=1)  # an open harness
    for facet, turn in ((2.5, 90), (8.5, -90)):
        decal(geo, FIGHTER, 5.9, facet, 1.0, 0.5, number, DECAL_DARK, turn=turn, lift=0.07, steps=(2, 1))
    patch(geo, FIGHTER, 4.1, 1.5, 0.8, 1.1, 13, HOT, rng, 0.09, rivets=2)
    return geo


def middle(rng):
    """Barrel between two breaks. The left wing hangs on it, the right one no longer does."""
    geo = Geo()
    lines = [seam(z, SLANT, k) for z, k in ((2.7, 0.9), (0.9, -1.0), (-1.0, -1.0), (-2.7, -0.8))]

    def pick(bay, facet):
        k = facet if facet < 6 else 10 - facet
        if (bay, facet) in ((1, 1), (1, 8), (0, 4), (2, 10)):
            return None
        code = SECONDARY if k > 3 or facet == 5 else ACCENT if (bay, facet) in ((1, 11), (0, 11)) else PRIMARY
        if bay == 0:
            return {"code": code, "tear": {0: (4, -0.6, 0)}}
        if bay == 2:
            return {"code": code, "tear": {2: (4, 0.6, 0)}, "curl": 0.10 if facet % 3 == 0 else 0}
        return code

    armour(geo, FIGHTER, lines, range(12), pick, rng, inset=0.18, height=0.05, da=1.6, frame=(0.11, 0.11), ends=(-2.2, 2.1))
    bed(geo, FIGHTER, [(0.8, 8.1), (0.8, 8.9), (-0.9, 8.9), (-0.9, 8.1)], 0.15, 0.7)
    bed(geo, FIGHTER, [(0.8, 1.1), (0.8, 1.9), (-0.9, 1.9), (-0.9, 1.1)], 0.15, 0.7)
    for z, x, y in ((2.3, 0.5, 0.6), (2.3, -0.7, -0.3), (-2.4, 0.6, -0.4), (-2.4, -0.4, 0.7)):  # frames and pipes that stick out of the breaks
        s = 1 if z > 0 else -1
        pipe(geo, [(x, y, z - s * 0.4), (x * 1.05, y, z + s * 0.2), (x * 1.3, y * 1.2, z + s * float(rng.uniform(0.4, 0.8)))], 0.07, 5, (HOT, BARE)[s > 0], smooth=1)
    # Stub on the right
    foil_body(geo, WING, -0.10, 0.14, 1, scale=0.7)
    for b in (0.2, 0.55, 0.8):
        foil_spar(geo, WING, b, 0.0, 0.22 + 0.1 * b, 0.12, steps=1)
    for side in (1, -1):
        foil_plate(geo, WING, side, [(0.0, 0.03), (0.16, 0.03), (0.16, 0.97), (0.0, 0.97)], PRIMARY if side > 0 else SECONDARY, rng, 0.04, {1: (6, -0.12, 0)})
    # Left wing, broken off at two thirds
    left = Geo()
    wing(left, rng, 0.0, 1.32, {1: (6, -0.30, 0)}, inner=False)
    geo.add(left.mirrored())
    strap(geo, FIGHTER, 1.9, 0.2, 6.2, 10.8, 0.08)
    return geo


def wing(geo, rng, a0, a1, torn, inner):
    """Wing between two places of its span. `torn` is the tear at its outer end, `inner` one at the root."""
    foil_body(geo, WING, a0 + (0.16 if inner else 0), a1 - 0.10, 4, scale=0.75)
    for b in (0.18, 0.5, 0.8):
        foil_spar(geo, WING, b, a0 + (0.02 if inner else 0), a1 - 0.02 + 0.10 * float(rng.uniform(-1, 1)) * (torn is not None), 0.10, steps=2)
    if torn:
        foil_rib(geo, WING, a1 - 0.06, 0.03, 0.97, 0.06)
    if inner:
        foil_rib(geo, WING, a0 + 0.10, 0.03, 0.97, 0.06)
    cuts = [a0, *[c for c in (0.5, 1.0, 1.5) if a0 + 0.12 < c < a1 - 0.12], a1]
    for side in (1, -1):
        for i, (s0, s1) in enumerate(zip(cuts, cuts[1:])):
            edges = {}
            if i == 0 and inner:
                edges[3] = (5, 0.16, 0)
            if i == len(cuts) - 2 and torn:
                edges[1] = torn[1]
            g = 0.012
            for b0, b1, code in ((0.02, 0.17, SECONDARY), (0.18, 0.72, (PRIMARY, ACCENT, PRIMARY, PRIMARY)[i] if side > 0 else (SECONDARY, PRIMARY)[i % 2]), (0.74, 0.98, SECONDARY)):
                foil_plate(geo, WING, side, [(s0 + g, b0), (s1 - g, b0), (s1 - g, b1), (s0 + g, b1)], code, rng, 0.04, dict(edges) or None)


def tail(rng, dead=False):
    """Engine and fins. The bell has lost some of its petals, the fin its tip."""
    geo = Geo()
    lines = [seam(z, SLANT, k) for z, k in ((-2.9, -0.9), (-4.6, -0.6), (-6.2, 0.0))]

    def pick(bay, facet):
        k = facet if facet < 6 else 10 - facet
        if (bay, facet) in ((1, 9), (0, 2)):
            return None
        code = SECONDARY if k > 3 or facet == 5 else HOT if bay == 1 and facet in (1, 7) else PRIMARY
        return {"code": code, "tear": {0: (4, -0.55, 0)}} if bay == 0 else code

    armour(geo, FIGHTER, lines, range(12), pick, rng, inset=0.18, height=0.05, da=1.6, frame=(0.11, 0.11), ends=(-6.2, -3.4))
    m = look((0, 0.04, -5.9), (0, 0, -1)) @ np.diag([1.45, 1.35, 1.35, 1])
    nozzle(geo, m, rng, 10, 14 if dead else 18, gone=(2, 3, 7), bent=(5,), light=MACHINERY if dead else None, emit=0.9)
    fin = Foil([((0, 1.0, -3.0), (0, 1.0, -6.4), 0.24), ((0, 2.9, -5.2), (0, 2.9, -7.1), 0.12)], up=(1, 0, 0))
    foil_body(geo, fin, 0, 0.78, 2, scale=0.7)
    for b in (0.25, 0.7):
        foil_spar(geo, fin, b, 0.6, 0.98 - 0.2 * b, 0.08, steps=1)
    for side in (1, -1):
        foil_plate(geo, fin, side, [(0.05, 0.02), (0.92, 0.02), (0.92, 0.70), (0.05, 0.70)], PRIMARY, rng, 0.04, {1: (5, -0.32, 0)})
        foil_plate(geo, fin, side, [(0.05, 0.72), (0.62, 0.72), (0.62, 0.97), (0.05, 0.97)], ACCENT, rng, 0.04, {1: (3, -0.12, 0)})
        decal(geo, fin.top if side > 0 else fin.bottom, 0.30, 0.38, 0.8, 0.8, "emblem", DECAL_ACCENT, lift=0.05, trim=(0.25, 0, 0.75, 1))
    for s, last in ((1, 1.0), (-1, 0.55)):
        plane = Foil([((s * 1.2, 0.2, -4.2), (s * 1.2, 0.2, -6.4), 0.2), ((s * 3.0, 0.3, -5.5), (s * 3.0, 0.3, -6.7), 0.1)])
        foil_body(geo, plane, 0, last * 0.92, 1, scale=0.8)
        for side in (1, -1):
            foil_plate(geo, plane, side, [(0.04, 0.02), (last - 0.02, 0.02), (last - 0.02, 0.97), (0.04, 0.97)], SECONDARY if side < 0 else PRIMARY, rng, 0.035, None if last == 1.0 else {1: (5, -0.2, 0)})
    return geo


def husk():
    model = Model("alien_husk")
    rng = np.random.default_rng(31)
    model.part("nose").add(nose(rng))
    model.part("hull").add(middle(rng))
    model.part("tail").add(tail(rng))
    right = Geo()
    wing(right, rng, 0.17, 2.0, None, inner=True)
    decal(right, WING.top, 1.24, 0.45, 1.1, 1.1, "07", DECAL_DARK, turn=90, lift=0.06, steps=(2, 2))
    lathe(right, [(-1.7, 0.10), (-1.4, 0.24), (0.9, 0.26), (1.5, 0.14), (1.8, 0.0)], move(7.4, 0.14, -1.8), 10, codes=[SECONDARY, ACCENT, PRIMARY, BARE], wear=[0, 1, 0.5, 1, 1])
    model.part("wing_r").add(right)
    end = Geo()
    wing(end, rng, 1.40, 2.0, None, inner=True)
    model.part("tip_l").add(end.mirrored())

    # The light that flies it: a spine through the breaks, a pilot who is only a glow, and threads
    light = model.part("soul")
    for z, r in ((2.85, 0.78), (-2.95, 0.74)):
        soul(light, move(0, -0.05, z), r, 12, 1.0, (1.15, 1.0), 0.85)
    soul(light, look((0, 0.95, 3.75), UP, (0, 0, 1)), 0.32, 10, 1.0, (1, 0.7), 1.1)
    soul(light, look((0, 1.42, 3.72), UP, (0, 0, 1)), 0.16, 8, 1.0, (0.9, 1), 1.2)
    threads(light, (0, -0.1, 3.7), (0, -0.1, 2.0), (1.35, 1.05), 9, rng, 0.030, 0.8, bow=0.75)
    threads(light, (0, -0.1, -2.1), (0, -0.1, -3.7), (1.25, 0.95), 9, rng, 0.030, 0.8, bow=0.75)
    threads(light, (1.75, -0.10, -1.3), (2.5, -0.08, -1.3), (1.7, 0.10), 7, rng, 0.026, 0.8, bow=0.9)
    threads(light, (-4.9, 0.02, -1.6), (-5.9, 0.06, -1.7), (1.3, 0.08), 6, rng, 0.026, 0.8, bow=0.9)
    hull = model.part("hull")
    trailing(hull, (-4.8, 0, -1.8), (0, -0.1, -1), 3.0, rng, 0.035)
    trailing(hull, (0.6, -1.3, -2.2), (0.05, -0.2, -1), 3.4, rng, 0.04)
    trailing(model.part("tail"), (-0.9, 0.5, -6.2), (-0.1, 0.05, -1), 2.6, rng, 0.04)
    for part, at in (("nose", (0, 0, 3.4)), ("tail", (0, 0, -3.4)), ("wing_r", (2.0, -0.1, -1.4)), ("tip_l", (-5.4, 0.04, -1.6)), ("soul", (0, 0, 0))):
        model.pivot(part, at)
    model.point("muzzle_nose", (0, 0, 9.0), (0, 0, 1))
    model.point("exhaust_tail", (0, 0.04, -7.4), (0, 0, -1), 0.62)
    model.point("smoke_hull", (0, 1.2, -1.0), UP)
    finish(model, 1.5, 0.35)


def finish(model, reach, spill=0.0, samples=64):
    for part, geo in model.parts.items():
        print(f"    {part:<16}{geo.triangles():>7}")
    model.finish(ao_distance=reach, ao_samples=samples, spill=spill)


# --- scrap heap -----------------------------------------------------------------------------


class Inside(Tube):
    """The hollow side of a curved plate."""

    def sign(self, a, b):
        return 1.0


def shard(geo, m, radius, arc, long, rng, rows=3, columns=4, thick=0.5, stripe=1):
    """Piece of the hull of a large ship: plates outside, frames inside, torn all round. A `stripe`
    of its old colours runs along one row of plates, as it did when the ship was whole."""
    outer, inner = Tube(radius, m), Inside(radius - thick, m)
    outline = [(-long / 2, -arc / 2), (long / 2, -arc / 2), (long / 2, arc / 2), (-long / 2, arc / 2)]
    ragged = tear(outline, {0: (7, 0, arc * 0.10), 1: (6, -long * 0.12, 0), 2: (7, 0, -arc * 0.10), 3: (6, long * 0.12, 0)}, rng)
    plate(geo, outer, ragged, [(0, -thick * 0.7, 0.6), (0, -0.04, 0.8)], SECONDARY, fill_code=MACHINERY, db=20, da=long / 2)
    plate(geo, inner, ragged, [(0, -thick * 0.7, 0.6), (0, 0.0, 0.8)], SECONDARY, db=20, da=long / 2)
    for i in range(rows):
        for j in range(columns):
            if rng.random() < 0.16:
                continue
            a0, a1 = (-0.44 + 0.88 * i / rows) * long, (-0.44 + 0.88 * (i + 1) / rows) * long
            b0, b1 = (-0.44 + 0.88 * j / columns) * arc, (-0.44 + 0.88 * (j + 1) / columns) * arc
            cell = [(a0 + 0.05, b0 + 0.2), (a1 - 0.05, b0 + 0.2), (a1 - 0.05, b1 - 0.2), (a0 + 0.05, b1 - 0.2)]
            edges = {}
            if i == 0:
                edges[3] = (4, (a1 - a0) * 0.35, 0)
            if i == rows - 1:
                edges[1] = (4, -(a1 - a0) * 0.35, 0)
            curl = float(rng.uniform(0.2, 0.7)) if i == rows - 1 and rng.random() < 0.6 else 0
            plate(geo, outer, tear(cell, edges, rng), sheet(0.12 * float(rng.uniform(0.7, 1.4)), -0.1, 0.03, 0.02), ACCENT if j == stripe else (SECONDARY if rng.random() < 0.12 else PRIMARY), db=None if edges else arc / columns / 2, tone=shade(rng, 0.45),
                  lift=(lambda a, _b, a0=a0, a1=a1, curl=curl: curl * np.clip((a - a0) / (a1 - a0) * 1.5 - 0.5, 0, 1) ** 2) if curl else None)  # fmt: skip
    for i in range(rows + 1):
        z = (-0.42 + 0.84 * i / rows) * long
        bs = np.linspace(-arc * 0.46, arc * 0.46, 5)
        girder(geo, *inner.at(np.full(5, z), bs), 0.32, 0.42, -0.42, SECONDARY)
    for j in range(3):
        b = (-0.3 + 0.3 * j) * arc
        zs = np.linspace(-long * 0.44, long * 0.46, 3)
        girder(geo, *inner.at(zs, np.full(3, b)), 0.2, 0.3, -0.7, BARE)
    return outer


def scrap_heap():
    """Where a fighter ended: the husk of tomorrow, wedged between the plates that killed it."""
    model = Model("prop_scrap_heap")
    geo = model.part("hull")
    rng = np.random.default_rng(1313)
    k = 1.85
    size = np.diag([k, k, k, 1.0])
    # Same pieces as the husk, thrown apart. There are ten heaps in a mission, so they are simpler
    Detail.coarse = True
    geo.add(middle(rng), move(-0.6, 0.4, -0.8) @ rotate("z", 17) @ rotate("y", 8) @ size)
    geo.add(nose(rng, "05"), move(1.2, 0.8, 1.6) @ rotate("y", -13) @ rotate("x", 9) @ rotate("z", -8) @ size)
    geo.add(tail(rng, dead=True), move(-0.6, 0.2, -2.6) @ rotate("y", -20) @ rotate("z", 28) @ size)
    right = Geo()
    wing(right, rng, 0.17, 2.0, None, inner=True)
    decal(right, WING.top, 1.24, 0.45, 1.1, 1.1, "05", DECAL_DARK, turn=90, lift=0.06, steps=(2, 2))
    geo.add(right, move(1.3, -1.7, -1.2) @ rotate("z", -9) @ rotate("y", 17) @ size)
    end = Geo()
    wing(end, rng, 1.40, 2.0, None, inner=True)
    geo.add(end.mirrored(), move(-3.0, 2.0, -4.6) @ rotate("z", -30) @ rotate("y", -34) @ size)
    Detail.coarse = False
    # Plates of the ship it flew into, below and behind it, and one that stands up over the tail
    under = shard(geo, move(1.0, 6.4, 0.6) @ rotate("y", 24) @ rotate("x", 5) @ rotate("z", -98), 11.6, 104, 24, rng, 4, 5, stripe=3)
    decal(geo, under, 2.0, 10, 7.0, 3.5, "03", DECAL_DARK, turn=0, lift=0.24, steps=(4, 2))
    shard(geo, move(8.6, 0.2, -8.2) @ rotate("y", -38) @ rotate("x", 10) @ rotate("z", 145), 7.5, 88, 13, rng, 3, 4, stripe=3)
    shard(geo, move(-9.4, -1.4, 6.6) @ rotate("y", 66) @ rotate("z", 60), 7.0, 74, 9.5, rng, 2, 3, stripe=-1)
    # A frame of the same ship that has gone right through the fuselage, and what it dragged along
    for p, q, w in (((-9.5, -4.6, -7.0), (6.5, 4.4, 4.0), 0.9), ((11.5, -3.0, 6.0), (2.0, -1.5, -10.5), 0.7)):
        p, q = vec(*p), vec(*q)
        m = look((p + q) / 2, q - p)
        long = float(np.linalg.norm(q - p))
        for y in (0.5, -0.5):  # an I-beam with holes
            slab(geo, (w, w * 0.18, long), m @ move(0, y * w * 1.3, 0), SECONDARY)
        slab(geo, (w * 0.2, w * 1.3, long), m, BARE, 0.3)
        for z in np.arange(-long / 2 + 1.2, long / 2 - 0.8, 1.7):
            box(geo, (w * 0.95, w * 1.1, 0.14), m @ move(0, 0, z), 0.02, SECONDARY)
    for foot, way, long in (((-4.0, 1.5, -7.0), (-0.4, 0.3, -1), 8.0), ((3.2, 2.4, 9.0), (0.5, 0.2, 0.8), 6.0), ((9.8, -1.6, -3.4), (0.6, -0.5, -0.4), 5.5), ((-8.0, 1.0, 0.8), (-0.5, -0.6, 0.6), 5.0)):
        trailing(geo, foot, way, long, rng, 0.09, (RUBBER, HOT)[int(long) % 2])
    tatter(geo, (-7.4, 2.6, -3.0), (-10.2, 3.4, -4.6), (-0.4, 0.3, -1), 4.6, rng, strips=5)
    for _ in range(9):  # crumbs that never drifted away
        at = rng.uniform((-13, -5, -14), (13, 6, 14))
        slab(geo, rng.uniform(0.2, 1.1, 3) * (1, 0.25, 1), move(*at) @ rotate("x", float(rng.uniform(0, 180))) @ rotate("y", float(rng.uniform(0, 180))), (PRIMARY, BARE, SECONDARY)[int(rng.integers(3))])
    # An ember where the pilot was. It wakes up when he comes for his parts.
    light = model.part("soul")
    seat = move(1.2, 0.8, 1.6) @ rotate("y", -13) @ rotate("x", 9) @ rotate("z", -8) @ size
    soul(light, seat @ look((0, 0.98, 3.75), UP, (0, 0, 1)), 0.34, 12, 1.0, (1, 0.7), 1.1)
    soul(light, seat @ look((0, 1.46, 3.72), UP, (0, 0, 1)), 0.17, 10, 1.0, (0.9, 1), 1.2)
    soul(light, move(0.2, 0.3, 4.6), 1.5, 12, 0.9, (1.1, 0.9), 0.6)
    soul(light, move(-0.8, 0.3, -6.4), 1.4, 12, 0.9, (1.1, 0.9), 0.6)
    threads(light, (0.6, 0.6, 6.6), (-0.1, 0.4, 2.6), (2.3, 1.8), 7, rng, 0.05, 0.7, bow=0.8)
    threads(light, (-0.6, 0.4, -5.2), (-0.3, 0.3, -8.6), (2.2, 1.7), 7, rng, 0.05, 0.7, bow=0.8)
    model.point("light_soul", (1.0, 3.6, 8.6), UP, 26)
    model.point("smoke_hull", (0, 3, 0), UP)
    finish(model, 4.0, 0.2)


# --- scavenger ------------------------------------------------------------------------------


def scavenger():
    """A magpie: thin neck, big engine, folded arms, and a belly full of things that glitter."""
    model = Model("alien_scavenger")
    hull = model.part("hull")
    rng = np.random.default_rng(404)
    body = Sweep([((0, 0.1, 9.4), 0.10, 0.10), ((0, 0.45, 7.8), 0.62, 0.55), ((0, 0.70, 5.4), 0.98, 0.86), ((0, 0.75, 2.6), 1.30, 1.10), ((0, 0.70, -0.6), 1.55, 1.30), ((0, 0.62, -3.4), 1.25, 1.15), ((0, 0.55, -5.4), 0.95, 0.95)], keel=1.25)
    core(hull, body, 12, 12, 0.88, code=SINEW, a0=0.02)
    shells(hull, body, [0.0, 0.16, 0.30, 0.45, 0.60, 0.76, 0.92], count=14, flare=0.07, rng=rng, lip=0.04, tuck=0.12, light=True, end=False, glow=True)
    # A beak of fleet steel over the head, and other people's armour down the back
    for a0, a1, b0, b1, code in ((0.03, 0.20, 0.10, 0.40, PRIMARY), (0.24, 0.40, 0.14, 0.27, PRIMARY), (0.26, 0.42, 0.28, 0.42, ACCENT), (0.46, 0.63, 0.09, 0.24, PRIMARY), (0.44, 0.60, 0.26, 0.40, SECONDARY), (0.66, 0.84, 0.15, 0.36, PRIMARY)):
        outline = tear([(a0, b0), (a1, b0), (a1, b1), (a0, b1)], {1: (4, -0.05, 0)}, rng)
        plate(hull, body, outline, [(0, 0.02, 0), (0, 0.20, 0.8), (0.02, 0.225, 1)], code, db=None, tone=shade(rng))
        for a, b in ((a0 + 0.02, b0 + 0.02), (a0 + 0.02, b1 - 0.02)):
            lathe(hull, [(0, 0.07), (0.05, 0.05)], body.frame(a, b, 0.22) @ rotate("x", -90), 5, BARE, cap=(False, True))
    decal(hull, body, 0.54, 0.165, 1.2, 0.6, "08", DECAL_DARK, turn=90, lift=0.24, steps=(2, 1))
    for s in (1, -1):
        eye(hull, (s * 0.52, 0.78, 7.3), (s * 0.75, 0.35, 0.65), 0.27, emit=1.0, sides=12)
    lathe(hull, [(-0.4, 0.13), (1.2, 0.10), (1.25, 0.14), (1.6, 0.13), (1.6, 0.08), (1.3, 0.07)], look((0, 0.02, 8.0), (0, -0.02, 1)), 9, codes=[SECONDARY, BARE, BARE, BARE, RUBBER], wear=[0, 0.5, 1, 1, 1, 0])

    # The belly: a net of ribs around the loot of a hundred ships
    for k, z in enumerate((3.6, 2.2, 0.8, -0.6, -2.0, -3.2)):
        w = 1.75 - 0.10 * abs(k - 2.5) ** 1.6
        deep = 2.55 - 0.12 * abs(k - 2.5) ** 1.8
        for s in (1, -1):
            rib(hull, [(s * 1.0, 0.6, z), (s * (w + 0.35), -0.2, z + 0.15), (s * w, -0.9 * deep * 0.75, z + 0.1), (s * 0.35, -deep, z - 0.1)], 0.16, 0.12, rng, breaks=2, count=6, up=(0, 0, 1))
    hoard(hull, rng)
    for path in ([(0.2, -2.45, 3.4), (0.3, -2.75, 1.0), (0.1, -2.6, -1.4), (0, -2.0, -3.4)], [(1.75, -0.4, 3.5), (2.05, -0.6, 1.0), (1.9, -0.5, -1.6), (1.3, -0.1, -3.6)], [(-1.75, -0.6, 3.5), (-2.05, -0.8, 1.0), (-1.9, -0.6, -1.6), (-1.3, -0.1, -3.6)]):
        sinew(hull, path, 0.09, rng, count=6)

    # Tail feathers: strips of heat foil and one long aerial
    for s, x, long in ((1, 1.2, 4.6), (-1, -1.1, 5.4)):
        tatter(hull, (x, 1.25, -3.8), (x + s * 2.0, 1.05, -3.2), (s * 0.30, 0.10, -1), long, rng, code=FOIL, strips=4, tone=0.6)
    for s in (1, -1):  # short wings of somebody else's rudders
        fin = Foil([((s * 1.2, 0.9, 0.6), (s * 1.2, 0.9, -3.0), 0.26), ((s * 5.4, 2.0 if s > 0 else 1.4, -2.6), (s * 5.4, 2.0 if s > 0 else 1.4, -4.6), 0.12)])
        foil_body(hull, fin, 0, 1, 2, scale=0.8)
        for side in (1, -1):
            foil_plate(hull, fin, side, [(0.05, 0.03), (0.46, 0.03), (0.46, 0.96), (0.05, 0.96)], PRIMARY if s > 0 else ACCENT, rng, 0.05)
            foil_plate(hull, fin, side, [(0.50, 0.03), (0.96, 0.03), (0.96, 0.96), (0.50, 0.96)], SECONDARY if s > 0 else PRIMARY, rng, 0.05, {1: (4, -0.12, 0)})
        rope = sinew(hull, [(s * 0.9, 1.7, 0.2), (s * 1.8, 1.45, -0.4), (s * 2.8, 1.45, -1.2)], 0.13, rng)
        vein(hull, rope, 0.25, emit=0.9)

    # Engine: far too strong for so small a bird
    motor = model.part("engine")
    m = look((0, 0.5, -4.7), (0, 0, -1))
    shape = Tube(lambda z: np.interp(z, [0, 0.8, 2.4, 3.6], [1.2, 2.15, 2.4, 2.0]), m)
    lathe(motor, [(z, float(shape.radius(np.array([z]))[0]) - 0.22) for z in (0.0, 0.8, 1.6, 2.4, 2.9)], m, 18, MACHINERY)
    for ring, (z0, z1) in enumerate(((0.05, 0.95), (1.05, 2.25), (2.4, 3.4))):
        for i in range(9):
            if (ring, i) in ((1, 2), (1, 6), (2, 4)):
                continue
            code = (SECONDARY, (PRIMARY, HOT, ACCENT)[i % 3], SHELL)[ring]
            plate(motor, shape, [(z0, i * 40 + 1.5), (z1, i * 40 + 1.5), (z1, i * 40 + 38.5), (z0, i * 40 + 38.5)], sheet(0.09 * float(rng.uniform(0.8, 1.6)), -0.24, 0.03, 0.02), code, da=1.0, db=20, tone=shade(rng))
    maw(motor, (0, 0.5, -8.1), (0, 0, -1), 1.75, petals=8, rng=rng, claws=HORN, sides=16, throat=HOT, reach=0.8, depth=0.7)
    lashing(motor, m, 2.38, 1.0, 1.25, 1, 0.09, RUBBER, per_turn=16)
    lashing(motor, m, 2.42, 2.28, 2.35, 1, 0.09, RUBBER, per_turn=16)
    for t in (0.6, 2.4, 3.9, 5.3):
        c, s = math.cos(t), math.sin(t)
        rope = sinew(motor, [(c * 0.9, 0.55 + s * 0.8, -3.9), (c * 1.9, 0.5 + s * 1.9, -5.2), (c * 2.5, 0.5 + s * 2.5, -6.6)], 0.15, rng)
        vein(motor, rope, 0.25 if s > 0 else 0.75, emit=0.9)

    for s, side in ((1, "r"), (-1, "l")):
        arm(model.part(f"claw_{side}"), s, rng)
        model.pivot(f"claw_{side}", (s * 1.35, -0.1, 4.4))
    model.pivot("engine", (0, 0.5, -7))
    model.point("muzzle_nose", (0, 0.02, 9.7), (0, 0, 1))
    model.point("exhaust_tail", (0, 0.5, -8.6), (0, 0, -1), 1.3)
    model.point("smoke_engine", (0, 2.6, -6.4), UP)
    model.point("smoke_hull", (0, 1.8, 0), UP)
    model.point("hook", (0, -2.6, -2.4), (0, -1, -0.4))
    finish(model, 1.8, 0.16)


def arm(geo, s, rng):
    """Folding arm: closed it lies along the neck like the leg of a mantis. The game turns it out."""
    points = [vec(s * 1.35, -0.1, 4.4), vec(s * 3.3, -0.7, 2.7), vec(s * 3.7, -0.9, 7.0), vec(s * 2.7, -1.0, 9.6), vec(s * 0.9, -1.05, 11.2)]
    size = ((0.34, 0.40), (0.42, 0.46), (0.30, 0.38), (0.22, 0.30), (0.03, 0.04))
    for i, (p, q) in enumerate(zip(points, points[1:])):
        limb = Sweep([(p, *size[i]), ((p + q) / 2 + vec(s * 0.25, 0.1, 0), size[i][0] * 1.25, size[i][1] * 1.2), (q, *size[i + 1])], keel=1.2)
        core(geo, limb, 8, 5, 0.85)
        shells(geo, limb, [0.02, 0.5, 1.0] if i < 3 else [0.0, 1.0], count=8, flare=0.10, rng=rng, code=HORN if i > 1 else SHELL, light=True, glow=i == 1)
        if i in (1, 2):  # steel along the outer edge
            plate(geo, limb, [(0.12, 0.0 if s > 0 else 0.42), (0.86, 0.0 if s > 0 else 0.42), (0.80, 0.16 if s > 0 else 0.58), (0.16, 0.14 if s > 0 else 0.56)], [(0, -0.04, 0), (0, 0.10, 0.8), (0.02, 0.13, 1)], (PRIMARY, ACCENT)[i - 1], da=0.3, tone=shade(rng))
        if 0 < i:
            lathe(geo, [(-0.46, 0.12), (-0.40, 0.24), (-0.34, 0.33), (0.34, 0.33), (0.40, 0.24), (0.46, 0.12)], look(p, UP, (0, 0, 1)), 10, codes=[BARE, HOT, SECONDARY, HOT, BARE], wear=[0.4, 0.8, 1, 1, 0.8, 0.4], tone=0.3)
    # Two short thumbs that hold what the hook has caught
    for t in (0.45, 0.9):
        p = points[2] + (points[3] - points[2]) * t
        rib(geo, [p, p + vec(-s * 0.9, -0.1, 0.35), p + vec(-s * 1.4, -0.15, 1.1)], 0.13, 0.12, rng, breaks=2, count=6)


def hoard(geo, rng):
    """What glitters in its belly: foil, lenses, brass, a lamp or two that still burn."""
    lathe(geo, [(-3.6, 0.2), (-2.4, 0.8), (0.4, 1.0), (3.0, 0.75), (4.0, 0.2)], move(0, -0.9, 0), 8, RUBBER, tone=0.2)
    count = 84
    for i in range(count):
        # Even over the belly, so that no bare spot is left
        t = -3.1 + 6.9 * ((i * 0.618034) % 1)
        angle = math.pi * (0.94 + 1.12 * (i + 0.5) / count)
        r = 1.42 * (1 - (abs(t - 0.4) / 4.4) ** 2.2)
        at = vec(math.cos(angle) * r * 1.12, -0.9 + math.sin(angle) * r, t)
        m = move(*at) @ rotate("z", math.degrees(angle) - 90 + float(rng.normal(0, 28))) @ rotate("y", float(rng.uniform(0, 180))) @ rotate("x", float(rng.normal(0, 28)))
        kind = i % 9
        code = (FOIL, BARE, FOIL, LENS, FOIL, HOT, FOIL, ACCENT, BARE)[kind]
        size = float(rng.uniform(0.26, 0.52))
        if kind in (0, 4, 8):  # sheets and bars
            slab(geo, (size * 1.7, size * 0.35, size), m, code, shade(rng, 0.7))
        elif kind in (1, 5, 6):  # gear wheels, cups and rings
            lathe(geo, [(-0.1, size), (0.1, size), (0.12, size * 0.6), (0.0, size * 0.5)], m @ rotate("x", -90), 7, code, wear=[1, 1, 0.5, 0], tone=0.7)
        elif kind == 3:  # a lens in its mount
            port(geo, m @ move(0, size * 0.3, 0), size * 0.9, FOIL, inner=LENS, depth=0.04, height=0.06, sides=8)
        else:
            slab(geo, (size * 1.1, size, size * 1.3), m, code, shade(rng, 0.6))
    for z, x, y, code in ((2.6, 0.75, -2.0, LAMP), (0.6, -0.95, -2.05, LAMP), (-1.6, 0.5, -2.15, SIGNAL), (1.4, 1.35, -1.55, LAMP), (-0.4, 1.4, -1.5, LAMP), (2.2, -1.3, -1.5, LAMP), (-2.2, -1.0, -1.7, LAMP)):
        lathe(geo, [(-0.3, 0.14), (0.10, 0.14), (0.2, 0)], look((x, y, z), (x * 0.5, -1, 0)), 7, codes=[BARE, code], emit=[0, 1, 1], cap=(False, False))


MODELS = {"alien_husk": husk, "prop_scrap_heap": scrap_heap, "alien_scavenger": scavenger}
if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
    for name in wanted:
        MODELS[name]()
