"""Builds the player's vanguard: the third hull, an armoured bulldog.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/player_vanguard.py

Short, deep and hunched: a ram for a nose, a visor instead of a canopy, two pauldrons that stand
higher than the cockpit, wings that slope down like shields to heavy end plates, and flat slot
nozzles. Ring-shaped shield emitters sit on the pauldrons, in the wings and in the stern. From
behind: two humps over two bars of fire with a ring of light between them, under a low roof.
Nodes and places match the collision volumes of src/gameplay/PlayerShip.ts.
"""

import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fighterkit import cables, cannon, cockpit, edge_light, foil_core, panel_ring  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, DECAL_LIGHT, ENGINE, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP,
    UPRIGHT, Foil, Geo, Loft, Model, Plane, bolts, box, decal, lathe, light_strip, look, matrix, move,
    neon, panel_grid, pipe, plate, port, prism, profile, rotate, seam, skin, unit, vec, vent,
)  # fmt: skip

model = Model("player_vanguard")
rng = np.random.default_rng(36)


def tone(spread=0.5):
    return float(np.clip(0.5 + rng.normal(0, 0.24) * spread * 2, 0, 1))


def slabs(height, step=0.0, bevel=0.022, gap=0.022):
    """Section of an armour slab with broad bevels; `step` puts a second slab on it."""
    rings = profile(height, bevel, support=0, gap=gap)
    if step:
        rings = [*rings, (gap + 0.10, height, 0.4), (gap + 0.10, height + step - bevel, 0.8), (gap + 0.10 + bevel, height + step, 1.0)]
    return rings


def emitter(geo, m, radius, fins=8):
    """Shield emitter: glowing rings under claws, a lens in the middle. `m` has the normal as y."""
    r = radius
    up = m @ UPRIGHT
    lathe(geo, [(-0.08, r), (0.07, r), (0.10, r * 0.95), (0.10, r * 0.85), (0.045, r * 0.83)], up, 28, codes=[SECONDARY, BARE, BARE, RUBBER], wear=[0, 1, 1, 0.6, 0], cap=(False, False))
    lathe(geo, [(0.0, r * 0.84), (0.050, r * 0.83), (0.050, r * 0.74), (0.0, r * 0.73)], up, 28, codes=[-1, STRIP, -1], emit=[1, 1, 1, 1], cap=(False, False))
    lathe(geo, [(0.02, r * 0.75), (0.085, r * 0.72), (0.115, r * 0.62), (0.085, r * 0.52), (0.02, r * 0.49)], up, 28, codes=[MACHINERY, SECONDARY, SECONDARY, MACHINERY], wear=[0, 0.6, 0.8, 0.6, 0], cap=(False, False))
    lathe(geo, [(0.0, r * 0.50), (0.045, r * 0.49), (0.045, r * 0.40), (0.0, r * 0.39)], up, 24, codes=[-1, STRIP, -1], emit=[0.8] * 4, cap=(False, False))
    lathe(geo, [(0.02, r * 0.41), (0.10, r * 0.39), (0.12, r * 0.34), (0.16, r * 0.20), (0.175, 0.0)], up, 20, codes=[BARE, BARE, LENS, LENS], wear=[0, 1, 0.5, 0, 0], cap=(False, False))
    for i in range(fins):
        claw = m @ rotate("y", 360 / fins * (i + 0.5)) @ move(0, 0.10, r * 0.70)
        box(geo, (r * 0.11, 0.085, r * 0.46), claw, 0.014, BARE)


def tiles(geo, surface, a_values, b_values, size, height, code, skip=0.0):
    """Reactive armour: bricks in rows, a few of them already spent."""
    for a in a_values:
        for b in b_values:
            if rng.random() < skip:
                m = surface.frame(a, b, height * 0.5)
                bolts(geo, Plane(m), [(-size[1] * 0.3, -size[0] * 0.3), (size[1] * 0.3, size[0] * 0.3)], 0, 0.02)
                continue
            box(geo, (size[0], 0.07, size[1]), surface.frame(a, b, height + 0.028), 0.014, code, tone=tone(0.4))


# --- fuselage -------------------------------------------------------------------------------

FUSELAGE = Loft(
    [
        (5.90, [(0.34, 0.12), (0.62, 0.02), (0.78, -0.16), (0.80, -0.50), (0.62, -0.74), (0.32, -0.82)]),
        (5.10, [(0.40, 0.38), (0.80, 0.24), (1.02, -0.02), (1.06, -0.50), (0.84, -0.84), (0.42, -0.94)]),
        (3.80, [(0.46, 0.62), (0.96, 0.46), (1.26, 0.12), (1.32, -0.44), (1.04, -0.92), (0.54, -1.06)]),
        (2.20, [(0.52, 0.80), (1.08, 0.62), (1.42, 0.20), (1.48, -0.42), (1.16, -0.98), (0.62, -1.14)]),
        (0.40, [(0.56, 0.98), (1.14, 0.76), (1.48, 0.26), (1.52, -0.42), (1.20, -1.00), (0.66, -1.16)]),
        (-1.80, [(0.56, 1.06), (1.12, 0.82), (1.42, 0.28), (1.46, -0.38), (1.16, -0.94), (0.64, -1.10)]),
        (-3.80, [(0.52, 0.98), (1.00, 0.76), (1.24, 0.26), (1.28, -0.32), (1.02, -0.82), (0.58, -0.96)]),
        (-5.40, [(0.48, 0.80), (0.88, 0.62), (1.06, 0.22), (1.08, -0.28), (0.86, -0.70), (0.50, -0.82)]),
    ],
    bulge=[0.0, 0.02, 0.0, 0.02, 0.0, 0.0, 0.0],
)
RAKE = [0.0, 0.10, 0.30, 0.30, 0.10, 0.0]


def fuselage():
    geo = model.part("hull")
    skin(geo, FUSELAGE, -0.055, 14, MACHINERY)
    seams = [seam(z, RAKE, k) for z, k in ((5.80, -0.3), (4.75, -1), (3.45, -1), (1.95, -1), (0.35, -1), (-1.25, -1), (-1.60, -1), (-3.20, -1), (-4.55, -0.6), (-5.32, 0))]

    def side(bay, facet):
        shade = tone(0.3)
        if bay == 5:
            return None if facet in (0, 1) else {"code": SECONDARY, "height": 0.04, "tone": shade, "support": 0, "db": None}
        if facet == 0:
            return {"code": SECONDARY if bay in (2, 3) else PRIMARY, "tone": shade, "rings": slabs(0.07), "db": None}
        if facet == 1:
            return {"code": PRIMARY, "tone": shade, "rings": slabs(0.075, 0.045 if bay in (1, 2, 3) else 0), "cuts": {1: (0.22, 0.24), 3: (0.22, 0.24)}}
        if facet == 2:
            return {"code": ACCENT if bay == 0 else PRIMARY if bay < 4 else SECONDARY, "tone": shade, "rings": slabs(0.080, 0.05 if bay in (1, 2, 3) else 0), "cuts": {0: (0.24, 0.24), 2: (0.24, 0.24)}, "db": None}
        return {"code": SECONDARY, "rings": slabs(0.06), "tone": shade, "db": None}

    right = Geo()
    panel_grid(right, FUSELAGE, seams, range(0, 5), side, da=1.2)
    for z in (4.95, 4.40, 3.10, 2.35, 1.55, 0.75):
        bolts(right, FUSELAGE, [(z, 1.13), (z, 1.87)], 0.074, 0.028)
    for z0, z1 in ((4.20, 3.60), (2.95, 2.10), (1.30, 0.55)):
        neon(right, FUSELAGE, z0, z1, 2.50, 0.05, height=0.150)
    neon(right, FUSELAGE, 5.35, 4.95, 1.50, 0.05, code=LAMP, height=0.095, emit=0.8)
    vent(right, FUSELAGE.frame(-2.45, 0.5, 0.07), 1.05, 0.34, 8, SECONDARY, BARE)
    vent(right, FUSELAGE.frame(-3.95, 0.5, 0.07), 0.80, 0.30, 7, SECONDARY, BARE)
    for dz in (-1.36, -1.46, -1.56):
        pipe(right, [tuple(FUSELAGE.points(np.array([dz]), np.array([b]))[0]) for b in (-0.2, 0.0, 0.5, 1.0, 1.5, 2.0, 2.3)], 0.036, 6, HOT if dz != -1.46 else BARE)
    decal(right, FUSELAGE, 2.72, 1.50, 0.80, 0.34, "name", DECAL_DARK, turn=90, lift=0.126, steps=(3, 2))
    decal(right, FUSELAGE, 3.05, 3.42, 0.60, 0.17, "rescue", DECAL_LIGHT, turn=90, lift=0.066)
    decal(right, FUSELAGE, 1.10, 3.45, 0.55, 0.20, "danger", DECAL_LIGHT, turn=90, lift=0.066)
    geo.add(right)
    geo.add(right.mirrored())
    panel_grid(geo, FUSELAGE, seams, [5], lambda bay, _f: {"code": SECONDARY, "rings": slabs(0.05), "tone": tone(0.3), "db": None}, da=1.2)

    def deck(bay, _facet):
        if bay in (2, 3):
            return None  # the visor
        return {"code": RUBBER if bay == 1 else SECONDARY, "rings": slabs(0.06), "tone": 0.5}

    panel_grid(geo, FUSELAGE, seams[:7], [11], deck, da=1.0)
    ram()


def ram():
    """The nose is a weapon: a wedge of three slabs on shock absorbers, with hazard paint."""
    geo = model.part("hull")
    box(geo, (1.35, 0.80, 0.30), move(0, -0.34, 5.92), 0.05, MACHINERY)
    for s in (-1, 1):
        for y in (-0.08, -0.60):
            lathe(geo, [(0, 0.13), (0.10, 0.13), (0.11, 0.08), (0.42, 0.08)], look((s * 0.42, y, 5.85), (0, 0, 1)), 12, codes=[SECONDARY, BARE, BARE], wear=[0, 1, 0.5, 0.2], cap=(False, False))
    # Side view (z, y) extruded across the ship, in three pieces
    outline = [(6.12, -0.92), (6.42, -0.98), (6.98, -0.46), (7.02, -0.28), (6.62, 0.16), (6.12, 0.22)]
    for x, w, code, step in ((0.0, 0.62, ACCENT, 0.06), (0.52, 0.38, SECONDARY, 0.0), (-0.52, 0.38, SECONDARY, 0.0), (0.88, 0.30, SECONDARY, -0.14), (-0.88, 0.30, SECONDARY, -0.14)):
        across = matrix(vec(x, 0, step), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1))
        k = 1.0 if abs(x) < 0.7 else 0.86
        prism(geo, [(6.12 + (z - 6.12) * k, -0.34 + (y + 0.34) * k) for z, y in outline], w, across, 0.035, code, tone=0.45)
    for s in (-1, 1):
        light_strip(geo, Plane(matrix(vec(s * 0.52, -0.06, 6.86), vec(s, 0, 0), unit(vec(0, 0.70, 0.70)), unit(vec(0, -0.70, 0.70)))), -0.035, 0.035, -0.13, 0.13, height=0.02, frame=0.008)
        # Sensor cluster over the ram
        port(geo, FUSELAGE.frame(5.50, 0.5 if s > 0 else 10.5, 0.07), 0.11, SECONDARY, inner=LENS, depth=0.03, height=0.05, sides=16)
    face = Plane(matrix(vec(0, -0.03, 6.80 + 0.06), vec(-1, 0, 0), unit(vec(0, 0.68, 0.73)), unit(vec(0, 0.73, -0.68))))
    decal(geo, face, 0.0, 0.0, 0.54, 0.34, "hazard", DECAL_DARK, lift=0.012)


# --- visor ----------------------------------------------------------------------------------

VISOR = Loft(
    [
        (4.05, [(0.24, 0.66), (0.44, 0.60), (0.56, 0.50), (0.60, 0.40)]),
        (3.35, [(0.30, 1.02), (0.54, 0.94), (0.68, 0.72), (0.74, 0.48)]),
        (2.45, [(0.34, 1.34), (0.60, 1.24), (0.76, 0.90), (0.82, 0.58)]),
        (1.45, [(0.34, 1.46), (0.60, 1.36), (0.76, 0.98), (0.82, 0.64)]),
        (0.55, [(0.32, 1.44), (0.58, 1.32), (0.72, 0.98), (0.78, 0.70)]),
    ],
    bulge=0.0,
)


def visor():
    """Armoured cupola: thick slabs with slits of glass between them."""
    frame = model.part("canopy")
    glass = model.glass_part("canopy")
    skin(glass, VISOR, -0.01, [0.70, 1.45, 2.45, 3.35, 3.98], 0, sub=1, caps=True)

    def slab(polygon, code, height=0.085, step=0.0, geo=frame):
        plate(geo, VISOR, polygon, slabs(height, step, bevel=0.018, gap=0.0), code, da=1.0, tone=tone(0.3))

    # Roof: two slabs and a hatch ring; the gap in front of them is the main slit
    slab([(2.32, -0.98), (2.32, -0.02), (1.50, -0.02), (1.50, -0.98)], PRIMARY, 0.09)
    slab([(1.42, -0.98), (1.42, -0.02), (0.60, -0.02), (0.60, -0.98)], PRIMARY, 0.09, 0.04)
    slab([(4.05, -0.96), (4.05, -0.04), (3.42, -0.04), (3.42, -0.96)], SECONDARY, 0.07)
    right = Geo()
    slab([(2.46, 0.04), (2.46, 0.50), (0.60, 0.50), (0.60, 0.04)], PRIMARY, 0.085, geo=right)
    slab([(4.05, 0.04), (4.05, 0.92), (3.34, 0.92), (3.42, 0.04)], SECONDARY, 0.07, geo=right)
    slab([(4.05, 1.62), (2.30, 1.55), (0.60, 1.45), (0.60, 2.96), (4.05, 2.96)], PRIMARY, 0.095, 0.045, geo=right)
    slab([(1.05, 0.54), (1.05, 1.44), (0.60, 1.42), (0.60, 0.54)], SECONDARY, 0.07, geo=right)
    # Bars between the panes
    for z0, z1 in ((3.36, 3.24), (2.52, 2.38), (1.68, 1.56)):
        slab([(z0, 0.02), (z0, 1.62), (z1, 1.62), (z1, 0.02)], SECONDARY, 0.05, geo=right)
    slab([(3.40, -0.08), (3.40, 0.06), (2.34, 0.06), (2.34, -0.08)], SECONDARY, 0.05, geo=right)
    for z in (3.6, 2.7, 1.8, 0.9):
        bolts(right, VISOR, [(z, 1.95), (z, 2.75)], 0.095, 0.024)
    frame.add(right)
    frame.add(right.mirrored())
    ring = VISOR.frame(1.0, 7.5, 0.12)
    lathe(frame, [(-0.02, 0.27), (0.05, 0.27), (0.07, 0.24), (0.07, 0.19), (0.03, 0.18), (0.05, 0.0)], ring @ UPRIGHT, 20, codes=[BARE, BARE, BARE, RUBBER, SECONDARY], wear=[0, 1, 1, 0.5, 0, 0], cap=(False, False))
    cockpit(model.part("hull"), 0.0, -0.45)


# --- back and stern -------------------------------------------------------------------------

BACK = Loft(
    [
        (0.62, [(0.32, 1.38), (0.58, 1.26), (0.72, 0.96), (0.78, 0.72)]),
        (-0.60, [(0.36, 1.44), (0.64, 1.30), (0.78, 1.02), (0.84, 0.80)]),
        (-2.60, [(0.36, 1.40), (0.64, 1.26), (0.78, 1.00), (0.84, 0.80)]),
        (-4.30, [(0.32, 1.22), (0.58, 1.08), (0.72, 0.86), (0.78, 0.66)]),
        (-5.35, [(0.28, 0.98), (0.50, 0.88), (0.64, 0.70), (0.70, 0.54)]),
    ],
    bulge=0.0,
)


def back():
    geo = model.part("hull")
    skin(geo, BACK, -0.05, 8, MACHINERY)
    seams = [seam(z, [0, 0.08, 0.2, 0.2], -1) for z in (0.55, -0.75, -2.35, -2.65, -3.95, -5.25)]

    def side(bay, facet):
        if bay == 2:
            return None
        return {"code": PRIMARY if facet < 2 else SECONDARY, "tone": tone(0.3), "rings": slabs(0.065), "db": None, "cuts": {1: (0.18, 0.3), 2: (0.18, 0.3)} if facet == 0 else {}}

    right = Geo()
    panel_grid(right, BACK, seams, [0, 1, 2], side, da=1.2)
    for z0, z1 in ((0.35, -0.72), (-0.95, -2.35), (-2.85, -3.95), (-4.15, -5.15)):
        neon(right, BACK, z0, z1, 1.50, 0.05, height=0.095, da=1.2)
    for dz in (0.0, 0.09):
        pipe(right, [(*BACK.points(np.array([-2.46 - dz]), np.array([b]))[0][:2], -2.46 - dz) for b in (0.0, 0.5, 1.0, 1.5, 2.0, 2.5)], 0.034, 6, BARE if dz else HOT)
    geo.add(right)
    geo.add(right.mirrored())
    panel_grid(geo, BACK, seams, [7], lambda bay, _f: None if bay in (1, 2) else {"code": (SECONDARY, 0, 0, ACCENT, SECONDARY)[bay], "rings": slabs(0.07), "tone": 0.5, "db": None}, da=1.2)
    # The first emitter sits in the spine
    seat = BACK.frame(-1.58, 7.5, 0.0)
    box(geo, (0.70, 0.16, 1.42), seat @ move(0, -0.01, 0), 0.03, SECONDARY)
    emitter(geo, seat @ move(0, 0.10, 0), 0.40, fins=6)

    # Stern: a bulkhead with a big emitter ring, coolers above and below, light bars
    stern = Plane(matrix(vec(0, 0.02, -5.36), vec(-1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    plate(geo, stern, [(0.78, -0.46), (0.78, 0.46), (0.52, 0.86), (-0.28, 1.00), (-0.66, 0.78), (-0.78, 0.44), (-0.78, -0.44), (-0.66, -0.78), (-0.28, -1.00), (0.52, -0.86)],
          [(0, -0.2, 0), (0, 0.12, 0.7), (0.025, 0.145, 1), (0.13, 0.145, 0), (0.15, 0.05, 0.4)], SECONDARY,
          codes=[PRIMARY, PRIMARY, PRIMARY, SECONDARY], fill_code=MACHINERY, tone=0.4)  # fmt: skip
    emitter(geo, stern.m @ move(0, 0.06, -0.06), 0.46)
    for x in (-0.66, 0.66):
        vent(geo, stern.m @ move(x, 0.06, -0.08), 0.62, 0.20, 7, SECONDARY, HOT, tilt=-32)
    light_strip(geo, stern, 0.50, 0.56, -0.34, 0.34, height=0.13, frame=0.012)
    lathe(geo, [(-0.05, 0.05), (0.0, 0.055), (0.04, 0.0)], look((0, 0.98, -5.42), (0, 0.2, -1)), 10, LAMP, emit=[1, 1, 1], cap=(False, False))
    model.point("beacon_tail", (0, 0.98, -5.48), (0, 0.2, -1))


# --- pauldrons ------------------------------------------------------------------------------


def slab_section(cx, cy, w, h, c, lean=0.0):
    """Box section with chamfers; `lean` pulls the outer edge down."""
    return [(cx - w + c, cy + h), (cx + w - c, cy + h - lean * 0.6), (cx + w, cy + h - c - lean), (cx + w, cy - h + c),
            (cx + w - c, cy - h), (cx - w + c, cy - h), (cx - w, cy - h + c), (cx - w, cy + h - c)]  # fmt: skip


PAULDRON = Loft(
    [
        (3.05, slab_section(2.06, 0.34, 0.46, 0.20, 0.10)),
        (2.20, slab_section(2.28, 0.56, 0.78, 0.40, 0.18, 0.10)),
        (0.80, slab_section(2.42, 0.80, 0.98, 0.62, 0.30, 0.22)),
        (-1.40, slab_section(2.46, 0.86, 1.04, 0.68, 0.32, 0.26)),
        (-3.00, slab_section(2.36, 0.80, 0.94, 0.58, 0.28, 0.22)),
        (-3.90, slab_section(2.26, 0.70, 0.78, 0.42, 0.20, 0.14)),
    ],
    half=False, bulge=[0.0, 0.04, 0.02, 0.0, 0.0, 0.0, 0.0, 0.03],
)  # fmt: skip


def pauldrons():
    geo = Geo()
    skin(geo, PAULDRON, -0.06, 8, MACHINERY)
    lines = [0, 0, 0.18, 0.18, 0, 0, 0, 0]

    def cut(z):
        return [z - s for s in lines]

    seams = [cut(2.98), cut(2.02), cut(0.62), cut(-0.98), cut(-2.58), cut(-3.70)]

    def spec(bay, facet):
        if facet in (4, 5):
            return {"code": SECONDARY, "height": 0.03, "tone": 0.4, "support": 0}
        code = PRIMARY if facet in (0, 1, 7) else SECONDARY
        return {"code": ACCENT if bay == 0 and facet in (0, 1, 2) else code, "height": 0.095, "tone": tone(0.3), "bevel": 0.024, "support": 0,
                "cuts": {1: (0.20, 0.16), 2: (0.20, 0.16)} if facet == 1 else {}}  # fmt: skip

    panel_ring(geo, PAULDRON, seams, range(8), spec, da=1.0, db=0.5)
    # Reactive bricks on the slope, an emitter on the crown
    tiles(geo, PAULDRON, (1.62, 1.06), (0.22, 0.5, 0.78), (0.34, 0.46), 0.095, SECONDARY)
    tiles(geo, PAULDRON, (0.18, -0.36, -1.32, -1.86, -2.34), (1.28, 1.72), (0.20, 0.42), 0.095, SECONDARY, skip=0.15)
    crown = PAULDRON.frame(-0.18, 0.48, 0.10)
    box(geo, (1.30, 0.14, 1.36), crown, 0.04, SECONDARY)
    emitter(geo, crown @ move(0, 0.08, 0), 0.60)
    vent(geo, PAULDRON.frame(-1.78, 0.5, 0.110), 1.05, 0.90, 8, SECONDARY, BARE)
    vent(geo, PAULDRON.frame(-3.12, 0.5, 0.110), 0.70, 0.80, 6, SECONDARY, HOT)
    neon(geo, PAULDRON, 1.80, 0.62, 2.40, 0.055, height=0.125, da=1.0)
    neon(geo, PAULDRON, 0.36, -1.10, 2.40, 0.055, height=0.125, da=1.0)
    neon(geo, PAULDRON, -1.34, -2.60, 2.40, 0.055, height=0.125, da=1.0)
    neon(geo, PAULDRON, -2.78, -3.55, 0.94, 0.05, height=0.125, da=1.0)
    neon(geo, PAULDRON, -2.78, -3.55, 0.06, 0.05, height=0.125, da=1.0)
    decal(geo, PAULDRON, 2.55, 0.5, 0.62, 0.30, "chevrons", DECAL_DARK, turn=90, lift=0.105, steps=(2, 2))
    bolts(geo, PAULDRON, [(z, b) for z in (1.86, 0.80, 0.42, -0.82, -1.16, -2.42) for b in (0.06, 0.94)], 0.098, 0.028)
    hull = model.part("hull")
    hull.add(geo)
    hull.add(geo.mirrored())


# --- engines --------------------------------------------------------------------------------

NX, NY = 2.10, 0.04
NACELLE = Loft(
    [
        (1.30, slab_section(NX, -0.36, 0.86, 0.42, 0.14)),
        (0.30, slab_section(NX, -0.24, 0.96, 0.58, 0.24)),
        (-1.60, slab_section(NX, -0.06, 1.02, 0.78, 0.36)),
        (-3.80, slab_section(NX, NY, 1.02, 0.80, 0.40)),
        (-5.20, slab_section(NX, NY, 0.98, 0.70, 0.36)),
    ],
    half=False, bulge=0.0,
)  # fmt: skip


def engine():
    geo = Geo()
    skin(geo, NACELLE, -0.05, 9, MACHINERY, z=(-5.15, 0.0))
    lines = [0, 0, 0.14, 0.14, 0, 0, 0.14, 0.14]

    def cut(z, k=1.0):
        return [z - s * k for s in lines]

    seams = [cut(1.05, 0), cut(-0.35), cut(-1.85), cut(-3.45), cut(-3.80), cut(-5.02, 0.4)]

    def style(bay, facet):
        if bay == 3:
            return None
        shade = tone(0.3)
        if bay == 4:
            return {"code": HOT if facet in (3, 4, 5) else PRIMARY if facet in (0, 1, 7) else SECONDARY, "height": 0.07, "tone": shade, "bevel": 0.020, "support": 0}
        return {"code": PRIMARY if facet in (1, 2) else SECONDARY, "height": 0.07 if facet < 3 else 0.05, "tone": shade, "bevel": 0.018, "support": 0}

    panel_ring(geo, NACELLE, seams, range(8), style, da=1.3, db=None)
    for i, z in enumerate((-3.54, -3.65, -3.76)):
        ring = [NACELLE.points(np.array([z]), np.array([b]))[0] for b in np.arange(0, 8.01, 0.5)]
        middle = np.array([NX, NY, z])
        pipe(geo, [middle + (p - middle) * 0.985 for p in ring], 0.042, 6, (HOT, BARE, HOT)[i])
    neon(geo, NACELLE, -4.05, -4.90, 0.5, 0.06, height=0.10, da=1.2)
    decal(geo, NACELLE, -4.45, 2.5, 0.50, 0.24, "danger", DECAL_LIGHT, turn=90, lift=0.076)
    bolts(geo, NACELLE, [(z, b) for z in (-3.98, -4.95) for b in (0.10, 0.90, 1.2, 1.8)], 0.072, 0.024)
    # Torn-off spars: only seen when the wing is gone
    for z, length in ((0.0, 0.62), (-1.6, 0.90), (-3.0, 0.70)):
        box(geo, (length, 0.28, 0.46), move(2.98 + length / 2, -0.10, z), 0.03, BARE, tone=0.2)
        pipe(geo, [(2.95, 0.0, z - 0.4), (3.15 + length * 0.5, -0.04, z - 0.42)], 0.06, 7, HOT)
    box(geo, (0.18, 0.32, 4.2), move(3.08, -0.10, -1.6), 0.035, MACHINERY)
    intake(geo)
    slot_nozzle(geo)
    ear(geo)

    model.part("engine_r").add(geo)
    model.part("engine_l").add(geo.mirrored())
    for side, s in (("r", 1), ("l", -1)):
        model.point(f"exhaust_{side}", (s * NX, NY, -6.35), (0, 0, -1), 0.56)
        model.point(f"smoke_engine_{side}", (s * (NX + 0.2), 1.05, -4.2), (0, 1, -0.4))
        model.point(f"beacon_fin_{side}", (s * 3.10, 1.66, -5.62), (s, 0.6, 0))


def intake(geo):
    """Low, armoured intake behind a grille of slanted bars."""
    isle = Geo.new_isle()
    bs = np.arange(0, 8, 0.5)

    def ring(z, inset, wear=0.0):
        p, n = NACELLE.at(np.full(len(bs), z), bs)
        q = p - n * inset
        q[:, 2] = z - np.clip((z + 0.1) / 1.2, 0, 1) * (q[:, 1] + 0.36) * 0.55
        return geo.verts(q, wear)

    rows = [ring(-0.10, 0.0), ring(1.05, 0.0), ring(1.10, -0.06, 0.5), ring(1.30, -0.04, 1), ring(1.34, 0.04, 1), ring(1.26, 0.11, 0.6), ring(0.60, 0.14), ring(-0.40, 0.20)]
    for i, code in enumerate((None, SECONDARY, BARE, BARE, BARE, SECONDARY, RUBBER)):
        if code is not None:
            geo.strip(rows[i], rows[i + 1], code, isle, 0.5)
    geo.face(rows[-1], MACHINERY, isle)
    geo.face(rows[1], -1, isle)
    for y in (-0.60, -0.42, -0.24, -0.06):
        box(geo, (1.55, 0.045, 0.26), move(NX, y, 1.02 - (y + 0.36) * 0.55) @ rotate("x", 24), 0.012, BARE)
    for x in (-0.40, 0.40):
        box(geo, (0.06, 0.74, 0.30), move(NX + x, -0.34, 0.90), 0.014, SECONDARY)


def slot_nozzle(geo):
    """Flat nozzle: three flaps above and three below a bar of fire, between thick cheeks."""
    w, h = 0.80, 0.46
    for s in (-1, 1):
        cheek = matrix(vec(NX + s * (w + 0.07), NY, 0), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1))
        prism(geo, [(-5.05, -0.60), (-5.95, -0.60), (-6.38, -0.34), (-6.38, 0.34), (-5.95, 0.60), (-5.05, 0.60)], 0.15, cheek, 0.028, SECONDARY, tone=0.35)
        prism(geo, [(-5.25, -0.42), (-5.85, -0.42), (-6.16, -0.24), (-6.16, 0.24), (-5.85, 0.42), (-5.25, 0.42)], 0.22, cheek @ move(0, s * 0.02, 0), 0.02, PRIMARY, tone=0.5)
    for s in (-1, 1):
        for i, x in enumerate((-0.535, 0.0, 0.535)):
            for k, (z, y, long, tilt, code) in enumerate(((-5.42, h + 0.06, 0.62, 5, SECONDARY), (-5.96, h - 0.03, 0.72, 13, HOT))):
                m = move(NX + x, NY + s * y, z) @ rotate("x", -s * tilt)
                box(geo, (0.515, 0.075, long), m, 0.016, code, tone=0.3 + 0.2 * ((i + k) % 2))
            rod = move(NX + x, NY + s * (h + 0.13), -5.62) @ rotate("x", -s * 8)
            box(geo, (0.07, 0.06, 0.46), rod, 0.012, BARE)
    box(geo, (2 * w, 2 * h + 0.10, 0.12), move(NX, NY, -5.06), 0.02, MACHINERY)
    fire = Plane(matrix(vec(NX, NY, -5.16), vec(-1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    isle = Geo.new_isle()
    xs, ys = np.linspace(-w, w, 7), (-h, -h * 0.45, 0, h * 0.45, h)
    grid = [[geo.vert(fire.points(np.array([y]), np.array([x]))[0] + (0, 0, -0.10 * (1 - (x / w) ** 2) * (1 - (y / h) ** 2)), 0, 0.10 + 0.9 * (1 - abs(y / h)) ** 0.8 * (1 - (x / w) ** 4 * 0.6)) for x in xs] for y in ys]
    for j in range(4):
        for i in range(6):
            quad = (grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1])
            c = np.cross(geo.v[quad[1]] - geo.v[quad[0]], geo.v[quad[2]] - geo.v[quad[0]])
            geo.face(quad if c[2] > 0 else quad[::-1], ENGINE, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)
    for y in (-0.22, 0.0, 0.22):  # flame holders
        box(geo, (2 * w - 0.04, 0.035, 0.16), move(NX, NY + y, -5.50), 0.008, HOT)
    for x in (-0.268, 0.268):
        box(geo, (0.035, 2 * h - 0.06, 0.22), move(NX + x, NY, -5.46), 0.008, HOT)


def ear(geo):
    """Short, thick stabiliser on the outer shoulder of the nacelle."""
    root, tip = vec(2.62, 0.62, 0), vec(3.12, 1.62, 0)
    up = unit(vec(-(tip - root)[1], (tip - root)[0], 0))
    fin = Foil([(root + (0, 0, -3.55), root + (0, 0, -5.25), 0.30), (tip + (0, 0, -4.70), tip + (0, 0, -5.75), 0.20)], up=up)
    foil_core(geo, fin, 4)
    for surface in (fin.top, fin.bottom):
        for polygon, code, height in (
            ([(0.04, 0.02), (0.96, 0.02), (0.96, 0.22), (0.04, 0.18)], BARE, 0.018),
            ([(0.04, 0.21), (0.58, 0.23), (0.58, 0.95), (0.04, 0.95)], PRIMARY, 0.040),
            ([(0.61, 0.24), (0.96, 0.25), (0.96, 0.95), (0.61, 0.95)], ACCENT, 0.036),
        ):  # fmt: skip
            plate(geo, surface, polygon, profile(height, 0.013, base=-0.03, support=0, gap=0.010), code, db=0.3, tone=tone(0.3))
    a, b = fin.top.points(np.array([0.10, 0.92]), np.array([1.0, 1.0]))
    edge_light(geo, a, b, up, 0.11)


# --- wings ----------------------------------------------------------------------------------

WING = Foil(
    [
        ((2.95, 0.10, 1.05), (2.95, 0.10, -4.10), 0.58),
        ((4.60, -0.14, 0.55), (4.60, -0.14, -4.05), 0.50),
        ((6.10, -0.42, -0.05), (6.10, -0.42, -3.85), 0.42),
    ],
    blunt=(0.42, 0.20),
)


def wing():
    geo = Geo()
    foil_core(geo, WING, 8)
    top = [
        ([(0.05, 0.012), (0.985, 0.012), (0.985, 0.16), (0.05, 0.14)], BARE, 0.034, 0),
        ([(1.015, 0.012), (1.94, 0.012), (1.94, 0.18), (1.015, 0.16)], BARE, 0.032, 0),
        ([(0.10, 0.165), (0.985, 0.185), (0.985, 0.30), (0.10, 0.30)], ACCENT, 0.060, 0),
        ([(0.10, 0.325), (0.985, 0.325), (0.985, 0.74), (0.10, 0.74)], PRIMARY, 0.060, 0),
        ([(1.015, 0.185), (1.40, 0.19), (1.40, 0.74), (1.015, 0.74)], PRIMARY, 0.060, 0.035),
        ([(1.425, 0.19), (1.92, 0.20), (1.92, 0.74), (1.425, 0.74)], PRIMARY, 0.060, 0.035),
        ([(0.12, 0.770), (0.985, 0.770), (0.985, 0.985), (0.12, 0.985)], SECONDARY, 0.040, 0),
        ([(1.015, 0.770), (1.92, 0.770), (1.92, 0.985), (1.015, 0.985)], SECONDARY, 0.038, 0),
    ]
    for side, surface in ((1, WING.top), (-1, WING.bottom)):
        for polygon, code, height, step in top:
            if side < 0 and code == PRIMARY:
                code = SECONDARY
            plate(geo, surface, polygon, slabs(height, step if side > 0 else 0, bevel=0.016, gap=0.012), code, db=0.30 if side > 0 else 0.5, tone=tone(0.35))
    for a in (0.3, 0.8, 1.25, 1.7):
        box(geo, (0.42, 0.08, 0.09), WING.top.frame(a, 0.755, 0.02), 0.016, BARE)
    light_strip(geo, WING.top, 0.984, 1.016, 0.19, 0.74, height=0.070, frame=0.012, db=0.2)
    # The emitter of the wing lies in the middle of the inner panel
    seat = WING.top.frame(0.64, 0.53, 0.055)
    emitter(geo, seat, 0.56, fins=8)
    bolts(geo, WING.top, [(a, b) for a in (0.15, 0.94) for b in (0.36, 0.70)], 0.060, 0.028)
    bolts(geo, WING.top, [(a, b) for a in (1.06, 1.36, 1.47, 1.87) for b in (0.22, 0.71)], 0.062, 0.026)
    decal(geo, WING.top, 1.21, 0.47, 0.84, 0.50, "number", DECAL_DARK, turn=90, lift=0.100, steps=(2, 3))
    decal(geo, WING.top, 1.67, 0.47, 0.60, 0.60, "emblem", DECAL_ACCENT, turn=90, lift=0.100, trim=(0.25, 0, 0.75, 1), steps=(2, 2))
    decal(geo, WING.top, 0.50, 0.235, 0.62, 0.24, "no_step", DECAL_DARK, turn=90, lift=0.064, steps=(2, 1))
    a, b = WING.top.points(np.array([0.14, 1.90]), np.array([1.0, 1.0]))
    edge_light(geo, a - (0, 0.03, 0), b - (0, 0.03, 0), vec(0, 1, 0), 0.10)
    end_plate(geo)
    gun(geo)
    model.part("wing_r").add(geo)
    model.part("wing_l").add(geo.mirrored())
    for side, s in (("r", 1), ("l", -1)):
        model.point(f"muzzle_{side}", (s * 3.9, -0.45, 2.2), (0, 0, 1))
        model.point(f"beacon_wing_{side}", (s * 6.52, 0.28, -3.95), (s, 0.4, -0.2))
        model.point(f"smoke_wing_{side}", (s * 4.4, 0.15, -2.2), (0, 1, -0.4))


def end_plate(geo):
    """Shield at the wing tip: two layers of slab with a line of light between them."""
    outer = matrix(vec(6.30, -0.44, 0), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1))
    outline = [(0.95, -0.12), (0.55, 0.52), (-2.40, 0.74), (-4.05, 0.68), (-4.45, 0.22), (-4.30, -0.40), (-3.30, -0.72), (-0.30, -0.66), (0.75, -0.34)]
    prism(geo, outline, 0.22, outer, 0.035, SECONDARY, tone=0.4)
    face = Plane(matrix(vec(6.41, -0.44, 0), vec(0, -1, 0), vec(1, 0, 0), vec(0, 0, 1)))

    def flip(points):
        return [(z, -y) for z, y in points]

    plate(geo, face, flip([(0.62, -0.10), (0.38, 0.40), (-1.10, 0.52), (-1.10, -0.54), (-0.25, -0.54), (0.50, -0.28)]), slabs(0.09, 0.04), ACCENT, tone=0.5)
    plate(geo, face, flip([(-1.22, 0.53), (-2.40, 0.62), (-2.62, 0.61), (-2.62, -0.58), (-1.22, -0.55)]), slabs(0.09, 0.04), PRIMARY, tone=0.45)
    plate(geo, face, flip([(-2.74, 0.61), (-3.92, 0.56), (-4.26, 0.18), (-4.14, -0.30), (-3.26, -0.58), (-2.74, -0.57)]), slabs(0.09), PRIMARY, tone=0.6)
    for z in (-1.16, -2.68):
        light_strip(geo, face, z - 0.030, z + 0.030, -0.50, 0.50, height=0.06, frame=0.008)
    decal(geo, face, -1.92, 0.0, 0.88, 0.50, "number", DECAL_DARK, turn=0, lift=0.136)
    bolts(geo, face, [(-2.86, -0.5), (-2.86, 0.46), (-3.9, -0.42), (-3.95, 0.24)], 0.09, 0.028)
    inner = Plane(matrix(vec(6.19, -0.44, 0), vec(0, 1, 0), vec(-1, 0, 0), vec(0, 0, 1)))
    plate(geo, inner, [(-0.10, 0.16), (-2.40, 0.62), (-3.95, 0.56), (-3.95, 0.16)], slabs(0.05), SECONDARY, tone=0.5)
    light_strip(geo, inner, -3.60, -0.90, 0.20, 0.25, height=0.075, frame=0.010)
    lathe(geo, [(-0.04, 0.05), (0.02, 0.055), (0.06, 0.0)], look((6.36, 0.28, -3.95), (0.6, 0.8, 0)), 10, LAMP, emit=[1, 1, 1], cap=(False, False))


def gun(geo):
    """Siege gun: one fat barrel in a square mantlet, recoil cylinders beside it."""
    pod = Loft(
        [
            (0.95, [(0.22, 0.22), (0.36, 0.08), (0.36, -0.16), (0.22, -0.30)]),
            (0.45, [(0.28, 0.27), (0.46, 0.10), (0.46, -0.20), (0.28, -0.36)]),
            (-1.80, [(0.28, 0.27), (0.46, 0.10), (0.46, -0.20), (0.26, -0.36)]),
            (-2.90, [(0.18, 0.16), (0.30, 0.06), (0.30, -0.12), (0.17, -0.22)]),
        ],
        m=move(3.9, -0.47, 0),
    )  # fmt: skip
    skin(geo, pod, -0.03, 5, MACHINERY)
    codes = (BARE, PRIMARY, SECONDARY, SECONDARY)
    panel_grid(geo, pod, [seam(z, [0, 0, 0.1, 0.1], -1) for z in (0.92, 0.35, -0.85, -1.85, -2.82)], range(8),
               lambda bay, _f: {"code": codes[bay], "rings": slabs(0.045, bevel=0.015, gap=0.012), "tone": tone(0.3), "db": None}, da=1.2)  # fmt: skip
    cannon(geo, look((3.9, -0.45, 0.86), (0, 0, 1)), 1.36, 0.150, sides=16, rings=3)
    for s in (-1, 1):
        lathe(geo, [(0, 0.055), (0.46, 0.055), (0.47, 0.035), (0.80, 0.035)], look((3.9 + s * 0.25, -0.40, 0.85), (0, 0, 1)), 9, codes=[SECONDARY, BARE, BARE], wear=[0.2, 1, 0.5, 0.3], cap=(False, True))
    box(geo, (0.64, 0.10, 0.09), move(3.9, -0.42, 1.60), 0.02, SECONDARY)
    prism(geo, [(0.30, -0.16), (0.55, 0.0), (0.30, 0.16), (-2.2, 0.16), (-2.5, 0.0), (-2.2, -0.16)], 0.30, move(3.9, -0.24, 0), 0.025, SECONDARY)


# --- chin guns, missile boxes ----------------------------------------------------------------


def weapons():
    geo = model.part("weapons")
    pod = Loft(
        [
            (5.70, [(0.30, 0.10), (0.46, 0.00), (0.44, -0.20), (0.24, -0.32)]),
            (5.05, [(0.38, 0.20), (0.62, 0.04), (0.60, -0.26), (0.32, -0.42)]),
            (3.90, [(0.40, 0.22), (0.66, 0.06), (0.62, -0.24), (0.34, -0.38)]),
            (3.05, [(0.24, 0.12), (0.40, 0.03), (0.36, -0.10), (0.20, -0.18)]),
        ],
        m=move(0, -0.92, 0),
    )  # fmt: skip
    skin(geo, pod, -0.03, 6, MACHINERY)
    codes = (BARE, PRIMARY, SECONDARY)
    panel_grid(geo, pod, [seam(z, [0, 0.05, 0.14, 0.14], -1) for z in (5.66, 5.20, 4.10, 3.12)], range(8),
               lambda bay, _f: {"code": codes[bay], "rings": slabs(0.050, bevel=0.015, gap=0.014), "tone": tone(0.3), "db": None}, da=1.2)  # fmt: skip
    for s in (-1, 1):
        cannon(geo, look((s * 0.25, -0.98, 5.55), (0, 0, 1)), 0.92, 0.095, sides=14, rings=3)
    eye = look((0, -1.02, 5.66), (0, -0.1, 1))
    lathe(geo, [(-0.08, 0.13), (0.06, 0.135), (0.09, 0.12), (0.08, 0.10)], eye, 16, BARE, wear=[0, 1, 1, 0.5], cap=(False, False))
    lathe(geo, [(0.02, 0.11), (0.07, 0.10), (0.11, 0.06), (0.12, 0.0)], eye, 14, LENS, cap=(False, False))
    model.point("muzzle_nose", (0, -0.98, 6.5), (0, 0, 1))
    # Missile bays under the nacelles, behind armoured flaps: four fat tubes
    rack = Geo()
    cx, cy = 2.10, -0.98
    prism(rack, [(0.45, -0.52), (0.45, 0.52), (-1.95, 0.52), (-2.35, 0.36), (-2.35, -0.36), (-1.95, -0.52)], 0.50, move(cx, cy, 0) @ rotate("z", 180), 0.05, SECONDARY, tone=0.4, taper=0.05)
    lid = Plane(move(cx, cy - 0.25, 0) @ rotate("z", 180))
    for z0, z1, code in ((-1.80, -0.74, PRIMARY), (-0.68, 0.32, PRIMARY)):
        for x0, x1 in ((-0.42, -0.02), (0.02, 0.42)):
            plate(rack, lid, [(z0, x0), (z1, x0), (z1, x1), (z0, x1)], slabs(0.05, bevel=0.015, gap=0.0), code, tone=tone(0.3))
    face = Plane(matrix(vec(cx, cy, 0.45), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    plate(rack, face, [(-0.22, -0.50), (0.22, -0.50), (0.22, 0.50), (-0.22, 0.50)], profile(0.03, 0.012, support=0), BARE, tone=0.3)
    for dx in (-0.36, -0.12, 0.12, 0.36):
        tube = matrix(vec(cx + dx, cy, 0.48), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0))
        port(rack, tube, 0.112, SECONDARY, depth=0.10, height=0.03, sides=12)
        lathe(rack, [(-0.10, 0.075), (-0.03, 0.058), (0.03, 0.0)], tube @ UPRIGHT, 9, ACCENT, cap=(False, False))
    geo.add(rack)
    geo.add(rack.mirrored())
    model.point("muzzle_missile_r", (cx, cy, 0.6), (0, 0, 1))
    model.point("muzzle_missile_l", (-cx, cy, 0.6), (0, 0, 1))


fuselage()
visor()
back()
pauldrons()
engine()
wing()
weapons()
# Hoses between the back and the pauldrons
hoses = Geo()
cables(hoses, [[(0.86, 0.92, z), (1.10, 1.06, z + 0.1), (1.38, 0.95, z + 0.05), (1.62, 1.05, z)] for z in (-0.2, -0.42, -2.9, -3.1)], 0.055, RUBBER, 7)
model.part("hull").add(hoses)
model.part("hull").add(hoses.mirrored())
model.point("smoke_hull", (0, 1.5, -2.5), (0, 1, -0.4))
model.finish()
