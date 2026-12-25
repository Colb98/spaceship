"""Builds the player's gunship: the second hull, a broad gun platform.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/player_gunship.py

Everything the interceptor is not: a blunt chisel nose, a flat, wide back, two broad nacelles with
two nozzles each, thick straight wings that end in rocket drums, and a tail beam that bridges the
nacelles like a gantry. From behind: four fires in a row under a goal post. It carries twin
cannons, long guns outside of them and a rotary gun in the chin. Nodes and places match the
collision volumes of src/gameplay/PlayerShip.ts.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fighterkit import cables, cannon, cockpit, edge_light, foil_core, nozzle, panel_ring  # noqa: E402
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, DECAL_LIGHT, ENGINE, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP,
    UPRIGHT, Foil, Geo, Loft, Model, Plane, Tube, bolts, box, decal, lathe, light_strip, look, matrix, move,
    neon, panel_grid, pipe, plate, port, prism, profile, rotate, seam, skin, unit, vec, vent,
)  # fmt: skip

model = Model("player_gunship")
rng = np.random.default_rng(24)


def tone(spread=0.5):
    return float(np.clip(0.5 + rng.normal(0, 0.24) * spread * 2, 0, 1))


def heavy(height, bevel=0.018, support=0.0, gap=0.018, step=0.0):
    """Section of a thick plate; `step` adds a second, narrower layer on top of it."""
    rings = profile(height, bevel, support=support, gap=gap)
    if step:
        rings = [*rings, (gap + 0.085, height, 0.4), (gap + 0.085, height + step - 0.012, 0.8), (gap + 0.097, height + step, 1.0)]
    return rings


# --- fuselage -------------------------------------------------------------------------------

# Feature lines from the top centre to the keel: deck edge, shoulder, upper side, lower side, bilge, keel edge.
FUSELAGE = Loft(
    [
        (6.45, [(0.20, 0.00), (0.38, -0.05), (0.50, -0.14), (0.52, -0.32), (0.42, -0.46), (0.22, -0.52)]),
        (5.70, [(0.30, 0.27), (0.60, 0.17), (0.80, -0.02), (0.86, -0.34), (0.70, -0.60), (0.36, -0.70)]),
        (4.50, [(0.38, 0.50), (0.76, 0.38), (1.04, 0.08), (1.12, -0.34), (0.90, -0.74), (0.46, -0.88)]),
        (3.00, [(0.42, 0.64), (0.90, 0.52), (1.22, 0.16), (1.30, -0.34), (1.04, -0.84), (0.54, -1.00)]),
        (1.20, [(0.46, 0.80), (0.98, 0.64), (1.34, 0.22), (1.42, -0.34), (1.12, -0.90), (0.60, -1.08)]),
        (-0.60, [(0.50, 0.98), (1.00, 0.76), (1.34, 0.26), (1.40, -0.34), (1.12, -0.90), (0.60, -1.08)]),
        (-2.80, [(0.48, 0.98), (0.96, 0.74), (1.22, 0.26), (1.26, -0.30), (1.00, -0.82), (0.56, -0.98)]),
        (-5.30, [(0.42, 0.74), (0.80, 0.56), (0.98, 0.20), (1.00, -0.22), (0.80, -0.62), (0.46, -0.76)]),
    ],
    bulge=[0.03, 0.03, 0.0, 0.03, 0.0, 0.0, 0.02],
)
CUT = [0.0, 0.0, 0.10, 0.10, 0.0, 0.0]


def fuselage():
    geo = model.part("hull")
    skin(geo, FUSELAGE, -0.045, 15, MACHINERY)
    seams = [seam(z, CUT, k) for z, k in ((6.38, 0), (5.62, -1), (4.62, -1), (4.30, -1), (3.05, -1), (1.55, -1), (0.35, 1), (-1.15, 1), (-1.50, 1), (-2.95, 1), (-4.25, 1), (-5.22, 0))]

    def side(bay, facet):
        """0 deck slope, 1 shoulder, 2 flank, 3 bilge, 4 bottom slope."""
        shade = tone(0.3)
        if bay == 0:
            return {"code": SECONDARY if facet < 3 else BARE, "height": 0.03, "tone": 0.4, "support": 0}
        if bay == 2:
            return {"code": ACCENT, "height": 0.030, "tone": shade, "support": 0} if facet in (1, 2) else {"code": SECONDARY, "height": 0.02, "tone": shade, "support": 0}
        if bay == 7:
            return None if facet in (0, 1) else {"code": SECONDARY, "height": 0.03, "tone": shade, "support": 0}  # open ring of machinery
        if facet in (0, 1):
            big = facet == 1 and bay in (3, 4, 5)
            return {"code": PRIMARY, "tone": shade, "rings": heavy(0.060, step=0.035 if big else 0), "cuts": {1: (0.16, 0.24), 2: (0.16, 0.24)} if facet == 1 else {}}
        if facet == 2:
            return {"code": PRIMARY if bay < 5 else SECONDARY, "tone": shade, "rings": heavy(0.055), "cuts": {2: (0.20, 0.3)}, "db": None}
        return {"code": SECONDARY, "height": 0.045, "tone": shade, "support": 0, "db": None}

    right = Geo()
    panel_grid(right, FUSELAGE, seams, range(0, 5), side, da=1.2)
    # Bolts on the big plates: this ship is riveted together
    for z in (5.40, 4.85, 4.10, 3.25, 2.80, 1.80, 1.30, 0.60):
        bolts(right, FUSELAGE, [(z, 1.14), (z, 1.86)], 0.060, 0.024)
    neon(right, FUSELAGE, 3.95, 2.95, 2.50, 0.045, height=0.075)
    neon(right, FUSELAGE, 2.75, 1.35, 2.50, 0.045, height=0.075)
    neon(right, FUSELAGE, 5.45, 4.75, 1.50, 0.035, code=LAMP, height=0.075, emit=0.8)
    vent(right, FUSELAGE.frame(-2.25, 0.5, 0.06), 0.95, 0.30, 8, SECONDARY, BARE)
    vent(right, FUSELAGE.frame(-3.55, 0.5, 0.06), 0.85, 0.28, 8, SECONDARY, BARE)
    vent(right, FUSELAGE.frame(0.45, 2.5, 0.055), 0.60, 0.30, 6, SECONDARY, SECONDARY)
    port(right, FUSELAGE.frame(-0.45, 2.5, 0.055), 0.12, BARE, inner=MACHINERY, sides=12)
    # Coolant ring in the open bay
    for dz in (-1.24, -1.33, -1.42):
        pipe(right, [tuple(FUSELAGE.points(np.array([dz]), np.array([b]))[0]) for b in (-0.2, 0.0, 0.5, 1.0, 1.5, 2.0, 2.3)], 0.034, 6, HOT if dz != -1.33 else BARE)
    # Boarding steps, thruster quad
    m = FUSELAGE.frame(5.15, 2.5, 0.055)
    box(right, (0.26, 0.06, 0.46), m, 0.014, SECONDARY)
    for dz in (-0.11, 0.11):
        port(right, m @ move(0, 0.03, dz), 0.066, HOT, sides=10)
    decal(right, FUSELAGE, 3.70, 1.50, 0.80, 0.34, "name", DECAL_DARK, turn=90, lift=0.104, steps=(3, 2))
    decal(right, FUSELAGE, 2.35, 3.45, 0.55, 0.20, "danger", DECAL_LIGHT, turn=90, lift=0.050)
    decal(right, FUSELAGE, 2.10, 1.50, 0.60, 0.17, "rescue", DECAL_DARK, turn=90, lift=0.104)
    decal(right, FUSELAGE, -2.05, 2.55, 0.50, 0.20, "notes_b", DECAL_LIGHT, turn=90, lift=0.062)
    geo.add(right)
    geo.add(right.mirrored())

    panel_grid(geo, FUSELAGE, seams, [5], lambda bay, _f: {"code": SECONDARY, "height": 0.04, "tone": tone(0.3), "split": 2 if bay in (4, 8) else 1, "support": 0, "db": None}, da=0.9)

    def deck(bay, _facet):
        if bay in (3, 4, 5):
            return None if bay != 5 else {"code": SECONDARY, "height": 0.03, "tone": 0.4, "support": 0}  # the canopy
        return {"code": RUBBER if bay < 3 else SECONDARY, "height": 0.045, "tone": 0.5}

    panel_grid(geo, FUSELAGE, seams[:9], [11], deck, da=0.75)
    # Blunt nose: an armoured plate with the eyes of the targeting set
    nose = Plane(matrix(vec(0, -0.26, 6.42), vec(-1, 0, 0), vec(0, 0, 1), vec(0, 1, 0)))
    plate(geo, nose, [(0.22, -0.34), (0.22, 0.34), (-0.02, 0.46), (-0.20, 0.36), (-0.20, -0.36), (-0.02, -0.46)], heavy(0.08), BARE, tone=0.35)
    port(geo, nose.m @ move(-0.17, 0.08, 0.0), 0.135, SECONDARY, inner=LENS, depth=0.03, height=0.05, sides=18)
    port(geo, nose.m @ move(0.15, 0.08, 0.05), 0.085, SECONDARY, inner=LENS, depth=0.03, height=0.04, sides=14)
    port(geo, nose.m @ move(0.17, 0.08, -0.11), 0.05, SECONDARY, depth=0.02, height=0.03, sides=10, light=STRIP)
    decal(geo, FUSELAGE, 5.15, 11.5, 0.42, 0.34, "chevrons", DECAL_ACCENT, lift=0.052)


# --- back: ammunition hump, coolers, stern --------------------------------------------------

HUMP = Loft(
    [
        (1.15, [(0.24, 1.42), (0.44, 1.30), (0.54, 1.02), (0.58, 0.66)]),
        (0.40, [(0.28, 1.50), (0.54, 1.36), (0.66, 1.04), (0.72, 0.70)]),
        (-1.40, [(0.30, 1.50), (0.58, 1.36), (0.70, 1.06), (0.76, 0.78)]),
        (-3.20, [(0.28, 1.36), (0.54, 1.22), (0.66, 0.96), (0.72, 0.70)]),
        (-4.90, [(0.24, 1.08), (0.46, 0.96), (0.58, 0.74), (0.62, 0.52)]),
    ],
    bulge=[0.03, 0.03, 0.0, 0.0, 0.03],
)


def back():
    geo = model.part("hull")
    skin(geo, HUMP, -0.04, 9, MACHINERY)
    seams = [seam(z, [0, 0, 0.12, 0.12], -1) for z in (1.10, 0.30, -0.95, -1.25, -2.35, -3.45, -4.82)]

    def side(bay, facet):
        if bay == 2:
            return None
        if facet == 0:
            return {"code": PRIMARY, "tone": tone(0.3), "rings": heavy(0.055)}
        return {"code": SECONDARY, "tone": tone(0.3), "height": 0.045, "cuts": {1: (0.12, 0.3)}, "support": 0, "db": None}

    right = Geo()
    panel_grid(right, HUMP, seams, [0, 1, 2], side, da=1.2)
    for z0, z1 in ((0.95, 0.38), (0.22, -0.88), (-1.32, -2.28), (-2.42, -3.38), (-3.52, -4.70)):
        neon(right, HUMP, z0, z1, 1.12, 0.05, height=0.075, da=0.75)
    for z in (-1.80, -2.90, -4.10):
        vent(right, HUMP.frame(z, 1.62, 0.045), 0.72, 0.20, 7, SECONDARY, SECONDARY)
    for z in (0.10, -0.75, -1.45, -2.15, -2.55, -3.25):
        bolts(right, HUMP, [(z, 0.16), (z, 0.84)], 0.055, 0.022)
    for dz in (0.0, 0.10, 0.20):
        pipe(right, [(*HUMP.points(np.array([-0.98 - dz]), np.array([b]))[0][:2], -1.0 - dz) for b in (0.0, 0.5, 1.0, 1.5, 2.0, 2.5)], 0.032, 6, BARE if dz else HOT)
    geo.add(right)
    geo.add(right.mirrored())
    panel_grid(geo, HUMP, seams, [7], lambda bay, _f: None if bay == 2 else {"code": ACCENT if bay in (1, 4) else SECONDARY, "rings": heavy(0.060), "tone": 0.5}, da=0.75)
    # Sensor dome behind the canopy, whip aerials
    m = HUMP.frame(-0.30, 7.5, 0.055)
    lathe(geo, [(-0.02, 0.22), (0.05, 0.22), (0.07, 0.19), (0.13, 0.17), (0.20, 0.10), (0.23, 0.0)], m @ UPRIGHT, 18, codes=[BARE, BARE, RUBBER, LENS, LENS], wear=[0, 1, 0.5, 0, 0, 0], cap=(False, False))
    for s in (-1, 1):
        lathe(geo, [(0, 0.022), (0.10, 0.016), (0.62, 0.005)], look((s * 0.42, 1.32, -3.7), (s * 0.12, 1, -0.45)), 5, BARE)

    # Stern: two cooler grills, a small thruster between them, light bars, tow eye
    stern = Plane(matrix(vec(0, 0.02, -5.28), vec(-1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    plate(geo, stern, [(0.62, -0.40), (0.62, 0.40), (0.42, 0.78), (-0.22, 0.90), (-0.62, 0.72), (-0.66, 0.40), (-0.66, -0.40), (-0.62, -0.72), (-0.22, -0.90), (0.42, -0.78)],
          [(0, -0.2, 0), (0, 0.10, 0.7), (0.02, 0.12, 1), (0.10, 0.12, 0), (0.12, 0.05, 0.4)], SECONDARY,
          codes=[PRIMARY, PRIMARY, PRIMARY, SECONDARY], fill_code=MACHINERY, tone=0.4)  # fmt: skip
    port(geo, stern.m @ move(0, 0.05, -0.12), 0.20, HOT, depth=0.14, height=0.16, sides=18, light=ENGINE)
    for x in (-0.46, 0.46):
        vent(geo, stern.m @ move(x, 0.06, -0.05), 0.74, 0.34, 9, SECONDARY, HOT, tilt=-32)
        light_strip(geo, stern, 0.40, 0.46, x - 0.16, x + 0.16, height=0.12, frame=0.012)
    decal(geo, stern, 0.30, 0.0, 0.36, 0.18, "number", DECAL_LIGHT, lift=0.056)
    box(geo, (0.10, 0.18, 0.10), stern.m @ move(0, 0.08, -0.52), 0.02, ACCENT)


# --- canopy: flat panes in heavy frames ------------------------------------------------------

CANOPY = Loft(
    [
        (4.40, [(0.20, 0.58), (0.34, 0.54), (0.42, 0.48), (0.44, 0.40)]),
        (3.60, [(0.26, 1.02), (0.42, 0.96), (0.50, 0.74), (0.52, 0.52)]),
        (2.75, [(0.28, 1.36), (0.46, 1.26), (0.56, 0.92), (0.58, 0.58)]),
        (1.75, [(0.28, 1.50), (0.46, 1.40), (0.57, 1.00), (0.60, 0.62)]),
        (1.05, [(0.27, 1.49), (0.45, 1.38), (0.55, 1.00), (0.58, 0.66)]),
    ],
    bulge=0.0,
)


def canopy():
    frame = model.part("canopy")
    glass = model.glass_part("canopy")
    skin(glass, CANOPY, 0.0, [1.10, 1.75, 2.75, 3.60, 4.32], 0, sub=1, caps=True)

    def hoop(z0, z1, height, code, lean=0.0):
        plate(frame, CANOPY, [(z0 + lean, -3.9), (z0, -1), (z0, 0), (z0 + lean, 2.9), (z1 + lean, 2.9), (z1, 0), (z1, -1), (z1 + lean, -3.9)],
              [(0, -0.03, 0), (0, height - 0.012, 0.8), (0.012, height, 1)], code, db=0.5, tone=0.45)  # fmt: skip

    hoop(3.68, 3.54, 0.045, SECONDARY, lean=-0.10)
    hoop(2.82, 2.68, 0.045, SECONDARY)
    hoop(1.82, 1.70, 0.045, SECONDARY)
    hoop(1.24, 1.02, 0.065, PRIMARY)
    right = Geo()
    # Rails along the edges of the panes
    for b, w, code in ((0.0, 0.10, SECONDARY), (1.0, 0.09, SECONDARY)):
        plate(right, CANOPY, [(4.34, b + 0.01), (4.34, b + w), (1.0, b + w), (1.0, b + 0.01)], profile(0.035, 0.010, support=0.0), code, da=0.85, tone=0.4)
    plate(right, CANOPY, [(4.40, 2.30), (3.2, 2.52), (1.0, 2.52), (1.0, 3.0), (4.40, 3.0)], profile(0.045, 0.012, support=0.0), SECONDARY, da=0.85, tone=0.4)
    for z in (3.15, 2.25, 1.5):
        box(right, (0.06, 0.045, 0.18), CANOPY.frame(z, 2.76, 0.05), 0.010, BARE)
    frame.add(right)
    frame.add(right.mirrored())
    # Lamp bar over the windscreen
    foot = CANOPY.frame(4.30, 7.5, 0.0)
    box(frame, (0.66, 0.07, 0.16), foot @ move(0, 0.03, 0.02), 0.018, SECONDARY)
    cockpit(model.part("hull"), 0.0, -0.05)


# --- nacelles -------------------------------------------------------------------------------

NX, NY = 2.12, 0.06
JETS = (1.60, 2.66)


def slab_section(cx, cy, w, h, c):
    return [(cx - w + c, cy + h), (cx + w - c, cy + h), (cx + w, cy + h - c), (cx + w, cy - h + c),
            (cx + w - c, cy - h), (cx - w + c, cy - h), (cx - w, cy - h + c), (cx - w, cy + h - c)]  # fmt: skip


NACELLE = Loft(
    [
        (0.95, slab_section(NX, -0.10, 0.98, 0.52, 0.14)),
        (0.10, slab_section(NX, -0.02, 1.04, 0.66, 0.20)),
        (-1.40, slab_section(NX, 0.06, 1.08, 0.80, 0.30)),
        (-3.60, slab_section(NX, NY, 1.10, 0.80, 0.34)),
        (-4.90, slab_section(NX, NY, 1.08, 0.70, 0.34)),
        (-5.55, slab_section(NX, NY, 1.04, 0.60, 0.30)),
    ],
    half=False, bulge=[0.02, 0.03, 0.02, 0.03, 0.0, 0.03, 0.02, 0.03],
)  # fmt: skip


def engine():
    geo = Geo()
    skin(geo, NACELLE, -0.045, 10, MACHINERY, z=(-5.5, -0.2))
    lines = [0, 0, 0.12, 0.12, 0, 0, 0.12, 0.12]

    def cut(z, k=1.0):
        return [z - s * k for s in lines]

    seams = [cut(0.72, 0), cut(-0.45), cut(-1.55), cut(-1.92), cut(-3.15), cut(-4.35), cut(-5.35, 0.3)]

    def style(bay, facet):
        if bay == 2:
            return None
        shade = tone(0.3)
        if bay == 5:
            return {"code": HOT, "height": 0.045, "tone": shade}
        if facet == 0:
            return {"code": PRIMARY, "height": 0.065, "tone": shade, "split": 2, "bevel": 0.018, "support": 0}
        if facet in (1, 7):
            return {"code": PRIMARY, "height": 0.060, "tone": shade, "bevel": 0.016, "support": 0}
        return {"code": SECONDARY, "height": 0.045, "tone": shade}

    panel_ring(geo, NACELLE, seams, range(8), style, da=1.3, db=None)
    for i, z in enumerate((-1.64, -1.82)):
        ring = [NACELLE.points(np.array([z]), np.array([b]))[0] for b in np.arange(0, 8.01, 0.5)]
        middle = np.array([NX, 0.06, z])
        pipe(geo, [middle + (p - middle) * 0.985 for p in ring], 0.048, 6, (HOT, BARE)[i])
    # Lights on both edges of the broad back, coolers in the middle of it
    for b in (0.045, 0.955):
        neon(geo, NACELLE, -2.05, -3.05, b, 0.05, height=0.085)
        neon(geo, NACELLE, -3.28, -4.25, b, 0.05, height=0.085)
    for z in (-1.02, -2.55, -3.78):
        for b in (0.27, 0.73):
            vent(geo, NACELLE.frame(z, b, 0.06), 0.74, 0.42, 7, SECONDARY, BARE if z > -2 else HOT)
    for z in (-0.62, -1.40, -2.05, -3.02, -3.28, -4.22):
        bolts(geo, NACELLE, [(z, 0.10), (z, 0.90)], 0.065, 0.022)
    # Flank armour: a second layer that carries the number
    flank = [(-1.95, 2.10), (-4.05, 2.10), (-4.30, 2.45), (-4.30, 2.90), (-1.95, 2.90)]
    plate(geo, NACELLE, flank, [*profile(0.085, 0.016, support=0.05)], PRIMARY, da=0.75, tone=0.55)
    decal(geo, NACELLE, -4.62, 2.5, 0.42, 0.2, "danger", DECAL_LIGHT, turn=90, lift=0.050)

    # Torn-off spars: only seen when the wing is gone
    for z, length in ((0.10, 0.55), (-1.45, 0.90), (-2.95, 0.70)):
        box(geo, (length, 0.24, 0.42), move(3.05 + length / 2, -0.06, z), 0.025, BARE, tone=0.2)
        pipe(geo, [(3.0, 0.02, z - 0.38), (3.2 + length * 0.5, 0.0, z - 0.40)], 0.055, 7, HOT)
    box(geo, (0.18, 0.30, 4.1), move(3.18, -0.06, -1.5), 0.035, MACHINERY)

    intake(geo)
    # Stern plate with two nozzles in it
    aft = Plane(matrix(vec(NX, NY, -5.42), vec(-1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    plate(geo, aft, [(0.52, -0.76), (0.52, 0.76), (0.26, 1.02), (-0.26, 1.02), (-0.52, 0.76), (-0.52, -0.76), (-0.26, -1.02), (0.26, -1.02)],
          [(0, -0.2, 0), (0, 0.06, 0.7), (0.02, 0.08, 1), (0.09, 0.08, 0.3), (0.10, 0.02, 0)], SECONDARY, codes=[HOT, HOT, HOT, SECONDARY], fill_code=MACHINERY, tone=0.3)  # fmt: skip
    for x in JETS:
        m = look((x, NY, -5.36), (0, 0, -1)) @ np.diag([0.62, 0.62, 0.78, 1.0])
        nozzle(geo, m, petals=10, sides=20, fine=False)
    light_strip(geo, aft, 0.395, 0.445, -0.34, 0.34, height=0.075, frame=0.010)
    light_strip(geo, aft, -0.445, -0.395, -0.34, 0.34, height=0.075, frame=0.010)
    # Post of the tail beam
    post(geo)

    model.part("engine_r").add(geo)
    model.part("engine_l").add(geo.mirrored())
    for side, s in (("r", 1), ("l", -1)):
        for name, x in zip(("inner", "outer"), JETS):
            model.point(f"exhaust_{name}_{side}", (s * x, NY, -6.22), (0, 0, -1), 0.38)
        model.point(f"smoke_engine_{side}", (s * (NX + 0.2), 0.95, -2.6), (0, 1, -0.4))
        model.point(f"beacon_fin_{side}", (s * 3.34, 2.12, -5.55), (s, 0.4, 0))


def intake(geo):
    """Broad ramp intake with a splitter in the middle."""
    isle = Geo.new_isle()
    bs = np.arange(0, 8, 0.5)

    def ring(z, inset, wear=0.0, scale=1.0):
        p, n = NACELLE.at(np.full(len(bs), z), bs)
        c = p.mean(0)
        q = c + (p - n * inset - c) * scale
        q[:, 2] = z + np.clip((z + 0.2) / 0.9, 0, 1) * (q[:, 1] + 0.10) * 0.75  # the upper lip reaches forward
        return geo.verts(q, wear)

    rows = [ring(-0.30, 0.0), ring(0.72, 0.0), ring(0.76, -0.045, 0.5), ring(0.92, -0.025, 1), ring(0.96, 0.035, 1), ring(0.90, 0.09, 0.6), ring(0.30, 0.12), ring(-0.60, 0.18)]
    for i, code in enumerate((None, BARE, BARE, BARE, BARE, SECONDARY, RUBBER)):
        if code is not None:
            geo.strip(rows[i], rows[i + 1], code, isle, 0.5)
    geo.face(rows[-1], MACHINERY, isle)
    geo.face(rows[1], -1, isle)
    box(geo, (0.09, 0.98, 1.25), move(NX, -0.06, 0.18), 0.02, SECONDARY)
    for x in (-0.52, 0.52):
        box(geo, (0.035, 0.92, 0.7), move(NX + x, -0.06, 0.05), 0.01, BARE)
    for y in (-0.36, 0.24):
        box(geo, (1.8, 0.03, 0.55), move(NX, y, 0.0), 0.008, BARE)
    box(geo, (0.06, 0.92, 1.4), move(1.13, -0.12, 0.35), 0.018, SECONDARY)


def post(geo):
    root, tip = vec(2.96, 0.62, 0), vec(3.28, 2.04, 0)
    up = unit(vec(-(tip - root)[1], (tip - root)[0], 0))
    fin = Foil([(root + (0, 0, -2.55), root + (0, 0, -5.40), 0.30), (tip + (0, 0, -4.15), tip + (0, 0, -6.05), 0.20)], up=up)
    foil_core(geo, fin, 4)
    for surface in (fin.top, fin.bottom):
        for polygon, code, height in (
            ([(0.04, 0.02), (0.97, 0.02), (0.97, 0.20), (0.04, 0.17)], BARE, 0.016),
            ([(0.04, 0.20), (0.48, 0.21), (0.48, 0.72), (0.04, 0.72)], PRIMARY, 0.034),
            ([(0.51, 0.21), (0.97, 0.22), (0.97, 0.72), (0.51, 0.72)], ACCENT, 0.030),
            ([(0.06, 0.75), (0.95, 0.75), (0.95, 0.97), (0.06, 0.97)], SECONDARY, 0.022),
        ):  # fmt: skip
            plate(geo, surface, polygon, profile(height, 0.010, base=-0.03, support=0, gap=0.010), code, db=0.25, tone=tone(0.3))
        bolts(geo, surface, [(0.10, 0.26), (0.42, 0.26), (0.10, 0.66), (0.42, 0.66)], 0.034, 0.018)
    a, b = fin.top.points(np.array([0.10, 0.92]), np.array([1.0, 1.0]))
    edge_light(geo, a, b, up, 0.10)
    # Shoe where the beam sits
    box(geo, (0.34, 0.20, 2.05), move(3.28, 2.06, -5.08), 0.05, SECONDARY, taper=0.05)
    lathe(geo, [(-0.04, 0.05), (0.02, 0.055), (0.06, 0.0)], look((3.46, 2.08, -5.4), (1, 0.2, 0)), 10, LAMP, emit=[1, 1, 1], cap=(False, False))


def beam():
    """Tail beam across both nacelles: rudder surface, light bar, the last thing the camera sees."""
    geo = model.part("hull")
    foil = Foil(
        [
            (vec(-3.14, 2.08, -4.25), vec(-3.14, 2.08, -5.95), 0.20), (vec(-1.2, 2.16, -4.05), vec(-1.2, 2.16, -5.75), 0.22), (vec(0, 2.17, -3.95), vec(0, 2.17, -5.70), 0.22),
            (vec(1.2, 2.16, -4.05), vec(1.2, 2.16, -5.75), 0.22), (vec(3.14, 2.08, -4.25), vec(3.14, 2.08, -5.95), 0.20),
        ],
    )  # fmt: skip
    foil_core(geo, foil, 4)
    for side, surface in ((1, foil.top), (-1, foil.bottom)):
        for a0, a1, code in ((0.03, 0.97, PRIMARY), (1.03, 1.97, SECONDARY), (2.03, 2.97, SECONDARY), (3.03, 3.97, PRIMARY)):
            plate(geo, surface, [(a0, 0.02), (a1, 0.02), (a1, 0.16), (a0, 0.16)], profile(0.018, 0.008, base=-0.03, support=0, gap=0.008), BARE, db=0.2, tone=0.4)
            plate(geo, surface, [(a0, 0.18), (a1, 0.18), (a1, 0.66), (a0, 0.66)], profile(0.034, 0.010, base=-0.03, support=0, gap=0.010), code if side > 0 else SECONDARY, da=None, db=0.24, tone=tone(0.35))
            plate(geo, surface, [(a0, 0.69), (a1, 0.69), (a1, 0.98), (a0, 0.98)], profile(0.024, 0.008, base=-0.03, support=0, gap=0.008), SECONDARY, db=0.24, tone=tone(0.3))
    plate(geo, foil.top, [(1.90, 0.20), (2.10, 0.20), (2.10, 0.64), (1.90, 0.64)], profile(0.052, 0.012), ACCENT, db=0.24)
    for s in (-1, 1):
        decal(geo, foil.top, 2 + s * 1.5, 0.42, 0.9, 0.46, "number", DECAL_DARK, turn=90, lift=0.040, steps=(2, 2))
    a, b = foil.top.points(np.array([0.15, 1.95]), np.array([1.0, 1.0]))
    edge_light(geo, a, b, vec(0, 1, 0), 0.10)
    a, b = foil.top.points(np.array([2.05, 3.85]), np.array([1.0, 1.0]))
    edge_light(geo, a, b, vec(0, 1, 0), 0.10)
    # Middle strut with the tail lamp
    prism(geo, [(-3.3, 0.0), (-3.55, -0.10), (-5.2, -0.09), (-5.5, 0.0), (-5.2, 0.09), (-3.55, 0.10)], 1.20, move(0, 1.62, 0), 0.03, SECONDARY)
    lathe(geo, [(-0.05, 0.05), (0.0, 0.055), (0.04, 0.0)], look((0, 2.16, -5.72), (0, 0, -1)), 10, LAMP, emit=[1, 1, 1], cap=(False, False))
    model.point("beacon_tail", (0, 2.16, -5.78), (0, 0, -1))


# --- shoulder decks -------------------------------------------------------------------------


def shoulders():
    geo = Geo()
    prism(geo, [(3.55, 1.02), (3.20, 1.42), (1.15, 3.05), (-0.40, 3.12), (-0.40, 1.1), (1.2, 1.1)], 0.16, move(0, 0.40, 0), 0.035, SECONDARY, tone=0.45, support=0.05)
    top = Plane(move(0, 0.48, 0))
    plate(geo, top, [(3.12, 1.38), (2.22, 2.06), (2.22, 1.24), (3.05, 1.24)], heavy(0.05), PRIMARY, tone=0.55)
    plate(geo, top, [(2.14, 2.12), (1.18, 2.90), (0.82, 2.94), (0.82, 1.24), (2.14, 1.24)], heavy(0.05, step=0.03), PRIMARY, tone=0.42)
    plate(geo, top, [(0.74, 2.96), (0.50, 2.98), (0.50, 1.24), (0.74, 1.24)], heavy(0.06), ACCENT)
    bolts(geo, top, [(2.95, 1.32), (2.32, 1.32), (2.32, 1.88), (2.02, 1.34), (0.94, 1.34), (0.94, 2.78), (2.02, 2.05)], 0.05, 0.024)
    decal(geo, top, 1.50, 1.85, 0.62, 0.30, "no_step", DECAL_DARK, turn=0, lift=0.086)
    # Channel between body and nacelle with fuel lines
    box(geo, (0.42, 0.10, 4.6), move(1.12, 0.40, -2.9), 0.02, MACHINERY)
    cables(geo, [[(1.06, 0.52, -0.3), (1.06, 0.52, -1.9), (1.10, 0.57, -2.15), (1.10, 0.57, -3.3), (1.06, 0.52, -5.1)]], 0.05, BARE, 8)
    cables(geo, [[(1.18, 0.50, -0.3), (1.18, 0.50, -2.2), (1.21, 0.53, -2.5), (1.21, 0.53, -3.6), (1.18, 0.48, -5.1)]], 0.036, HOT, 7)
    for z in (-0.9, -1.8, -2.9, -4.2):
        box(geo, (0.34, 0.14, 0.12), move(1.13, 0.54, z), 0.015, SECONDARY)
    hull = model.part("hull")
    hull.add(geo)
    hull.add(geo.mirrored())


# --- wings ----------------------------------------------------------------------------------

WING = Foil(
    [
        ((3.00, -0.05, 0.95), (3.00, -0.05, -4.05), 0.54),
        ((4.50, -0.14, 0.35), (4.50, -0.14, -3.85), 0.44),
        ((6.05, -0.24, -0.15), (6.05, -0.24, -3.70), 0.32),
    ],
    blunt=(0.30, 0.12),
)


def wing():
    geo = Geo()
    foil_core(geo, WING, 8)
    top = [
        ([(0.06, 0.012), (0.985, 0.012), (0.985, 0.14), (0.06, 0.12)], SECONDARY, 0.026),
        ([(1.015, 0.012), (1.90, 0.012), (1.90, 0.15), (1.015, 0.14)], SECONDARY, 0.024),
        ([(0.10, 0.145), (0.62, 0.150), (0.62, 0.445), (0.10, 0.445)], PRIMARY, 0.050),
        ([(0.64, 0.150), (0.985, 0.160), (0.985, 0.445), (0.64, 0.445)], PRIMARY, 0.042),
        ([(0.10, 0.465), (0.44, 0.465), (0.44, 0.735), (0.10, 0.735)], PRIMARY, 0.040),
        ([(0.46, 0.465), (0.985, 0.465), (0.985, 0.735), (0.46, 0.735)], PRIMARY, 0.050),
        ([(1.015, 0.165), (1.44, 0.17), (1.44, 0.735), (1.015, 0.735)], PRIMARY, 0.048),
        ([(1.46, 0.17), (1.60, 0.17), (1.60, 0.735), (1.46, 0.735)], ACCENT, 0.044),
        ([(1.62, 0.17), (1.88, 0.17), (1.88, 0.735), (1.62, 0.735)], PRIMARY, 0.040),
        ([(0.14, 0.765), (0.985, 0.765), (0.985, 0.985), (0.14, 0.985)], SECONDARY, 0.030),
        ([(1.02, 0.765), (1.86, 0.765), (1.86, 0.985), (1.02, 0.985)], SECONDARY, 0.028),
    ]
    for side, surface in ((1, WING.top), (-1, WING.bottom)):
        for polygon, code, height in top:
            if side < 0 and code == PRIMARY:
                code = SECONDARY
            plate(geo, surface, polygon, profile(height, 0.013, base=-0.03, support=0, gap=0.012), code,
                  da=None, db=0.30 if side > 0 else 0.5, tone=tone(0.35))  # fmt: skip
    for a in (0.3, 0.8, 1.3, 1.75):
        box(geo, (0.38, 0.07, 0.08), WING.top.frame(a, 0.75, 0.016), 0.014, BARE)
    light_strip(geo, WING.top, 0.984, 1.016, 0.17, 0.73, height=0.056, frame=0.011, db=0.19)
    decal(geo, WING.top, 0.735, 0.60, 0.62, 0.62, "emblem", DECAL_ACCENT, turn=90, lift=0.054, trim=(0.25, 0, 0.75, 1), steps=(2, 2))
    decal(geo, WING.top, 1.22, 0.45, 0.80, 0.50, "number", DECAL_DARK, turn=90, lift=0.052, steps=(2, 3))
    decal(geo, WING.top, 0.36, 0.30, 0.50, 0.22, "no_step", DECAL_DARK, turn=90, lift=0.054)
    bolts(geo, WING.top, [(a, b) for a in (0.14, 0.58) for b in (0.17, 0.42)], 0.050, 0.024)
    bolts(geo, WING.top, [(a, b) for a in (0.50, 0.95) for b in (0.49, 0.71)], 0.050, 0.024)
    bolts(geo, WING.top, [(a, b) for a in (1.05, 1.41) for b in (0.20, 0.71)], 0.048, 0.024)
    vent(geo, WING.top.frame(0.27, 0.60, 0.040) @ rotate("y", 90), 0.42, 0.72, 5, SECONDARY, SECONDARY)
    a, b = WING.top.points(np.array([0.16, 1.84]), np.array([1.0, 1.0]))
    edge_light(geo, a - (0, 0.01, 0), b - (0, 0.01, 0), vec(0, 1, 0), 0.075)

    guns(geo)
    drum(geo)
    model.part("wing_r").add(geo)
    model.part("wing_l").add(geo.mirrored())
    for side, s in (("r", 1), ("l", -1)):
        model.point(f"muzzle_{side}", (s * 3.9, -0.45, 2.2), (0, 0, 1))
        model.point(f"muzzle_long_{side}", (s * 5.05, -0.52, 2.65), (0, 0, 1))
        model.point(f"beacon_wing_{side}", (s * 6.62, -0.24, -3.55), (s, 0, -0.3))
        model.point(f"smoke_wing_{side}", (s * 4.4, 0.10, -2.2), (0, 1, -0.4))


def guns(geo):
    """Twin pulse cannon in a square housing at x = 3.9, one long gun outside of it."""
    pod = Loft(
        [
            (1.05, [(0.20, 0.20), (0.34, 0.06), (0.34, -0.14), (0.20, -0.28)]),
            (0.55, [(0.25, 0.25), (0.42, 0.08), (0.42, -0.18), (0.25, -0.34)]),
            (-1.75, [(0.25, 0.25), (0.42, 0.08), (0.42, -0.18), (0.24, -0.34)]),
            (-2.85, [(0.16, 0.14), (0.26, 0.05), (0.26, -0.10), (0.15, -0.20)]),
        ],
        bulge=0.02, m=move(3.9, -0.47, 0),
    )  # fmt: skip
    skin(geo, pod, -0.025, 6, MACHINERY)
    seams = [seam(z, [0, 0.0, 0.08, 0.08], -1) for z in (1.02, 0.45, -0.70, -0.95, -2.80)]
    codes = (BARE, PRIMARY, None, SECONDARY)
    panel_grid(geo, pod, seams, range(8), lambda bay, _f: None if codes[bay] is None else {"code": codes[bay], "height": 0.034, "tone": tone(0.3), "support": 0, "bevel": 0.012, "db": None}, gap=0.012, da=0.9)
    for dx in (-0.17, 0.17):
        cannon(geo, look((3.9 + dx, -0.45, 0.95), (0, 0, 1)), 1.25, 0.098, sides=11, rings=4)
    box(geo, (0.62, 0.10, 0.10), move(3.9, -0.45, 1.62), 0.02, SECONDARY)
    for s in (-1, 1):
        light_strip(geo, Plane(matrix(vec(3.9 + s * 0.435, -0.50, -0.10), vec(0, 1, 0), vec(s, 0, 0), vec(0, 0, 1))), -0.38, 0.38, -0.022, 0.022, height=0.030, frame=0.006)
    # Ammunition belt from the wing into the housing
    for i in range(7):
        t = i / 6
        box(geo, (0.26, 0.05, 0.075), move(3.42 - 0.02 * i, -0.22 - 0.20 * t, -1.15 + 0.09 * i) @ rotate("z", 40 - 30 * t), 0.008, BARE if i % 2 else ACCENT)
    # Long gun: slim fairing, long bare barrel with a flash hider
    fairing = Loft(
        [
            (0.75, [(0.07, 0.10), (0.13, 0.03), (0.13, -0.06), (0.06, -0.12)]), (0.10, [(0.11, 0.15), (0.19, 0.05), (0.19, -0.10), (0.10, -0.18)]),
            (-1.9, [(0.11, 0.15), (0.19, 0.05), (0.19, -0.10), (0.10, -0.18)]), (-2.7, [(0.05, 0.08), (0.09, 0.03), (0.09, -0.05), (0.04, -0.08)]),
        ],
        bulge=0.04, m=move(5.05, -0.50, 0),
    )  # fmt: skip
    skin(geo, fairing, -0.02, 5, MACHINERY)
    panel_grid(geo, fairing, [seam(z, [0, 0.04, 0.08, 0.10], -1) for z in (0.72, 0.0, -1.5, -2.65)], range(8),
               lambda bay, _f: {"code": (BARE, PRIMARY, SECONDARY)[bay], "height": 0.024, "tone": tone(0.3), "support": 0, "db": None}, gap=0.010, da=0.9)  # fmt: skip
    cannon(geo, look((5.05, -0.52, 0.68), (0, 0, 1)), 1.98, 0.070, sides=10, rings=3)
    box(geo, (0.05, 0.16, 0.30), move(5.05, -0.44, 1.35), 0.012, SECONDARY)
    # Rocket pods between the guns would hide the belly: two ports for flares instead
    for z in (-1.2, -1.55):
        port(geo, Plane(move(4.50, -0.40, z) @ rotate("x", 180)).m, 0.09, BARE, inner=MACHINERY, sides=10)


def drum(geo):
    """Rocket drum at the wing tip, 0.44 m in radius: seven tubes in front, a cap behind."""
    m = look((6.28, -0.24, 0), (0, 0, 1))
    body = Tube(lambda z: 0.40 - 0.10 * np.clip((-3.15 - z) / 0.8, 0, 1) ** 1.6, m)
    lathe(geo, [(-3.95, 0.24), (-3.2, 0.37), (0.20, 0.37), (0.24, 0.30)], m, 20, MACHINERY, cap=(True, True))
    for z0, z1, code, height in ((0.28, -0.10, BARE, 0.045), (-0.13, -0.95, PRIMARY, 0.050), (-1.00, -1.18, ACCENT, 0.056), (-1.23, -2.10, PRIMARY, 0.050), (-2.15, -3.90, SECONDARY, 0.045)):
        for k in range(4):
            b0, b1 = k * 90 + 46.4, k * 90 + 133.6
            plate(geo, body, [(z0, b0), (z0, b1), (z1, b1), (z1, b0)], profile(height, 0.012, base=-0.04, support=0), code, da=1.2, db=45, tone=tone(0.3))
    face = matrix(m[:3, 3] + (0, 0, 0.20), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0))
    for k in range(7):
        t = math.radians(60 * k)
        x, y = (0, 0) if k == 6 else (math.cos(t) * 0.235, math.sin(t) * 0.235)
        tube = face @ move(x, 0, -y)
        port(geo, tube, 0.098, SECONDARY, depth=0.10, height=0.045, sides=10)
        lathe(geo, [(-0.08, 0.06), (0.0, 0.045), (0.05, 0.0)], tube @ UPRIGHT, 7, ACCENT, cap=(False, False))
    lathe(geo, [(3.88, 0.25), (3.96, 0.26), (4.02, 0.20), (4.00, 0.13), (3.90, 0.11)], look((6.28, -0.24, 0), (0, 0, -1)), 16, codes=[BARE, BARE, BARE, RUBBER], wear=[0.5, 1, 1, 0.5, 0], cap=(False, False))
    lathe(geo, [(3.88, 0.13), (3.92, 0.12), (3.94, 0.0)], look((6.28, -0.24, 0), (0, 0, -1)), 14, STRIP, emit=[0.6, 0.8, 1.0], cap=(False, False))
    neon(geo, body, -1.28, -2.05, 0, 0.045, height=0.075, da=0.9)
    # Saddle on the wing and a stub fin above and below
    box(geo, (0.62, 0.42, 2.6), move(5.98, -0.24, -1.75), 0.05, SECONDARY, taper=0.06)
    for sy, long in ((1, 0.62), (-1, 0.50)):
        root, tip = vec(6.28, -0.24 + sy * 0.40, -2.15), vec(6.28 + 0.10, -0.24 + sy * (0.40 + long), -3.05)
        fin = Foil([(root, root + (0, 0, -1.45), 0.10), (tip, tip + (0, 0, -0.75), 0.06)], up=vec(1, 0, 0))
        foil_core(geo, fin, 4)
        for surface in (fin.top, fin.bottom):
            plate(geo, surface, [(0.10, 0.03), (0.96, 0.03), (0.96, 0.60), (0.10, 0.60)], profile(0.016, 0.006, base=-0.02, support=0, gap=0.006), PRIMARY, tone=tone(0.3))
            plate(geo, surface, [(0.10, 0.64), (0.96, 0.64), (0.96, 0.97), (0.10, 0.97)], profile(0.016, 0.006, base=-0.02, support=0, gap=0.006), ACCENT, tone=tone(0.3))


# --- chin turret and missile boxes ----------------------------------------------------------


def weapons():
    geo = model.part("weapons")
    # Ring under the nose and a ball with a six-barrel gun
    ring = look((0, -0.62, 4.55), (0, -1, 0), (0, 0, 1))
    lathe(geo, [(-0.15, 0.62), (0.12, 0.62), (0.16, 0.58), (0.20, 0.50), (0.14, 0.44)], ring, 28, codes=[SECONDARY, BARE, BARE, RUBBER], wear=[0, 1, 1, 0.3, 0], cap=(False, False))
    ball = look((0, -0.92, 4.55), (0, 0, 1))
    lathe(geo, [(0.46 * math.sin(x), 0.46 * math.cos(x)) for x in np.linspace(-1.35, 1.35, 8)], ball, 16, SECONDARY, tone=0.35)
    shell = Tube(lambda z: np.sqrt(np.clip(0.46**2 - z**2, 0.01, 1)), ball)
    for k in range(5):
        b0 = 198 + k * 29
        plate(geo, shell, [(-0.30, b0), (0.26, b0), (0.26, b0 + 26), (-0.30, b0 + 26)], profile(0.035, 0.010, support=0), PRIMARY if k in (1, 3) else SECONDARY, da=0.28, db=13, tone=tone(0.3))
    for s in (-1, 1):  # trunnions
        lathe(geo, [(0.0, 0.20), (0.10, 0.20), (0.13, 0.16), (0.13, 0.08), (0.10, 0.06)], look((s * 0.42, -0.92, 4.55), (s, 0, 0)), 16, codes=[BARE, BARE, BARE, RUBBER], wear=[0.3, 1, 1, 0.5, 0], cap=(False, True))
        box(geo, (0.09, 0.46, 0.34), move(s * 0.54, -0.76, 4.55), 0.02, SECONDARY)
    gun = look((0, -0.92, 4.85), (0, 0, 1))
    lathe(geo, [(0.0, 0.24), (0.22, 0.24), (0.26, 0.21), (0.40, 0.21), (0.43, 0.17)], gun, 20, codes=[SECONDARY, BARE, SECONDARY, BARE], wear=[0, 1, 0.8, 1, 0.4])
    for k in range(6):
        t = math.radians(60 * k + 30)
        barrel = gun @ move(math.cos(t) * 0.125, math.sin(t) * 0.125, 0.35)
        lathe(geo, [(0, 0.040), (1.24, 0.036), (1.25, 0.022), (1.15, 0.018)], barrel, 8, codes=[BARE, BARE, RUBBER], wear=[0.3, 0.8, 1, 0], cap=(False, True), tone=0.35)
    for z in (0.72, 1.52):
        lathe(geo, [(z, 0.10), (z, 0.185), (z + 0.06, 0.185), (z + 0.06, 0.10)], gun, 14, SECONDARY, wear=[0.5, 1, 1, 0.5], cap=(False, False))
    lathe(geo, [(0.3, 0.03), (1.5, 0.03)], gun, 6, BARE)
    port(geo, matrix(vec(0.24, -0.72, 4.93), vec(1, 0, 0), vec(0, 0.2, 1) / math.hypot(1, 0.2), vec(0, -1, 0.2) / math.hypot(1, 0.2)), 0.085, SECONDARY, inner=LENS, depth=0.02, height=0.03, sides=14)
    model.point("muzzle_nose", (0, -0.92, 6.45), (0, 0, 1))
    # Feed chute from the turret into the belly
    for i in range(8):
        box(geo, (0.26, 0.06, 0.09), move(0, -1.10 + 0.012 * i, 4.02 - 0.10 * i), 0.012, SECONDARY)

    # Missile boxes under the nacelles: six tubes each
    rack = Geo()
    cx, cy = 2.15, -1.00
    box(rack, (1.02, 0.50, 2.3), move(cx, cy, -0.75), 0.04, SECONDARY, tone=0.45)
    lid = Plane(move(cx, cy - 0.25, -0.75) @ rotate("z", 180))
    for z0, z1, code in ((-1.08, -0.42, PRIMARY), (-0.38, 0.28, PRIMARY), (0.32, 1.06, SECONDARY)):
        for x0, x1 in ((-0.46, -0.02), (0.02, 0.46)):
            plate(rack, lid, [(z0, x0), (z1, x0), (z1, x1), (z0, x1)], profile(0.028, 0.010, support=0), code, tone=tone(0.3))
    for s in (-1, 1):
        wall = Plane(matrix(vec(cx + s * 0.51, cy, -0.75), vec(0, -s, 0), vec(s, 0, 0), vec(0, 0, 1)))
        plate(rack, wall, [(-1.05, -0.20), (0.85, -0.20), (1.05, 0.0), (1.05, 0.20), (-1.05, 0.20)], profile(0.028, 0.010), PRIMARY, tone=0.55)
        decal(rack, wall, 0.25, 0.0, 0.80, 0.26, "danger", DECAL_DARK, turn=90 * s, lift=0.033)
    face = Plane(matrix(vec(cx, cy, 0.40), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    plate(rack, face, [(-0.23, -0.49), (0.23, -0.49), (0.23, 0.49), (-0.23, 0.49)], profile(0.03, 0.012), BARE, tone=0.3)
    for dx in (-0.32, 0.0, 0.32):
        for dy in (-0.115, 0.115):
            tube = matrix(vec(cx + dx, cy + dy, 0.43), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0))
            port(rack, tube, 0.102, SECONDARY, depth=0.10, height=0.025, sides=11)
            lathe(rack, [(-0.10, 0.065), (-0.03, 0.050), (0.025, 0.0)], tube @ UPRIGHT, 7, ACCENT, cap=(False, False))
    geo.add(rack)
    geo.add(rack.mirrored())
    model.point("muzzle_missile_r", (cx, cy, 0.5), (0, 0, 1))
    model.point("muzzle_missile_l", (-cx, cy, 0.5), (0, 0, 1))


fuselage()
back()
canopy()
shoulders()
engine()
beam()
wing()
weapons()
model.point("smoke_hull", (0, 1.4, -1.2), (0, 1, -0.4))
model.finish()
