"""Builds the player's interceptor.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/player_interceptor.py

A fast twin-engine fighter: needle nose with a chine, cranked wings whose outer panels rake
forward, canted fins on two armoured nacelles. Everything sits where the collision volumes of
src/gameplay/PlayerShip.ts are. The game camera looks from behind and slightly above, so the
tail, the nozzles and the upper decks get most of the detail.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, ENGINE, HIDDEN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP,
    UPRIGHT, Foil, Geo, Loft, Model, Plane, Tube, bolts, box, cut_corners, decal, lathe,
    light_strip, look, matrix, move, neon, panel_grid, pipe, plate, port, prism, profile, rotate, seam,
    skin, unit, vec, vent,
)  # fmt: skip

model = Model("player_interceptor")
rng = np.random.default_rng(12)


def tone(spread=0.5):
    return float(np.clip(0.5 + rng.normal(0, 0.24) * spread * 2, 0, 1))


# --- fuselage -------------------------------------------------------------------------------

# Feature lines from the top centre to the keel: deck edge, shoulder, upper side, chine, lower
# side, keel edge.
FUSELAGE = Loft(
    [
        (7.00, [(0.05, 0.02), (0.10, -0.01), (0.15, -0.05), (0.21, -0.10), (0.14, -0.17), (0.05, -0.20)]),
        (6.30, [(0.10, 0.16), (0.23, 0.11), (0.35, 0.01), (0.50, -0.11), (0.34, -0.25), (0.14, -0.32)]),
        (5.20, [(0.17, 0.37), (0.39, 0.27), (0.57, 0.07), (0.79, -0.12), (0.55, -0.37), (0.26, -0.48)]),
        (4.10, [(0.24, 0.56), (0.55, 0.42), (0.75, 0.13), (1.02, -0.12), (0.74, -0.47), (0.38, -0.63)]),
        (3.00, [(0.34, 0.68), (0.68, 0.53), (0.87, 0.17), (1.20, -0.11), (0.88, -0.58), (0.46, -0.78)]),
        (1.60, [(0.42, 0.80), (0.80, 0.62), (1.00, 0.21), (1.34, -0.09), (1.03, -0.67), (0.56, -0.90)]),
        (0.20, [(0.46, 1.00), (0.88, 0.74), (1.06, 0.26), (1.28, -0.07), (1.08, -0.72), (0.62, -0.97)]),
        (-1.60, [(0.46, 1.06), (0.86, 0.78), (1.04, 0.28), (1.14, -0.05), (1.02, -0.72), (0.60, -0.96)]),
        (-3.40, [(0.42, 0.95), (0.78, 0.70), (0.98, 0.27), (1.06, -0.03), (0.92, -0.62), (0.54, -0.82)]),
        (-5.20, [(0.36, 0.70), (0.64, 0.52), (0.82, 0.22), (0.88, -0.02), (0.74, -0.46), (0.42, -0.60)]),
    ],
    bulge=[0.05, 0.05, 0.0, 0.0, 0.0, 0.0, 0.03],
)
SLANT = [0.0, 0.06, 0.16, 0.34, 0.12, 0.0]


def fuselage():
    geo = model.part("hull")
    skin(geo, FUSELAGE, -0.035, 15, MACHINERY)
    seams = [
        seam(6.86, SLANT, -0.2), seam(6.12, SLANT, -0.6), seam(5.05, SLANT, -0.9), seam(4.18, SLANT, -0.9),
        seam(2.95, SLANT, -1.0), seam(1.75, SLANT, -1.0), seam(0.55, SLANT, -1.0), seam(-0.85, SLANT, -0.8),
        seam(-2.35, SLANT, -0.6), seam(-3.75, SLANT, -0.4), seam(-5.12, SLANT, -0.1),
    ]  # fmt: skip

    def side(bay, facet):
        """Right side: 0 deck slope, 1 upper side, 2 chine top, 3 chine underside, 4 lower side.

        Light above the chine, dark below; the pattern is in the shapes, not in the colours.
        """
        shade = tone(0.3)
        if bay == 0:
            return {"code": BARE if facet > 2 else SECONDARY, "height": 0.02, "tone": 0.4, "support": 0}
        if facet == 0:
            if bay in (3, 4):
                return {"code": SECONDARY, "height": 0.03, "tone": shade}
            return {"code": PRIMARY, "height": 0.034, "tone": shade, "cuts": {1: (0.14, 0.4)}}
        if facet == 1:
            code = ACCENT if bay == 3 else PRIMARY
            return {"code": code, "height": 0.031, "tone": shade, "cuts": {2: (0.16, 0.45)} if bay != 3 else {}}
        if facet == 2:
            return {"code": PRIMARY if bay < 5 else SECONDARY, "height": 0.028, "tone": shade, "db": None}
        if facet == 3:
            return {"code": SECONDARY, "height": 0.028, "tone": shade, "support": 0, "db": None}
        if bay in (6, 8):
            return {"code": SECONDARY, "height": 0.02, "tone": shade, "lengthwise": 2, "support": 0, "db": None}
        return {"code": SECONDARY, "height": 0.033, "tone": shade, "support": 0, "db": None}

    right = Geo()
    panel_grid(right, FUSELAGE, seams, range(0, 5), side, da=0.62)

    # Neon line under the shoulder of the nose, broken by the plates.
    for z0, z1 in ((2.7, 1.45), (1.3, 0.1)):
        neon(right, FUSELAGE, z0, z1, 1.80, 0.035, height=0.055)
    # Chine lights near the nose
    neon(right, FUSELAGE, 5.75, 5.15, 2.5, 0.03, code=LAMP, height=0.058, emit=0.7)

    # Attitude thruster quad in the nose, service ports, probes
    m = FUSELAGE.frame(5.55, 1.5, 0.028)
    box(right, (0.20, 0.05, 0.42), m, 0.012, SECONDARY)
    for dz in (-0.1, 0.1):
        port(right, m @ move(0, 0.022, dz), 0.052, HOT, sides=10)
    port(right, FUSELAGE.frame(3.72, 4.4, 0.03), 0.10, BARE, inner=MACHINERY, sides=12)
    pipe(right, [(0.30, -0.02, 6.55), (0.36, -0.03, 6.75), (0.37, -0.04, 7.35)], 0.012, 5, BARE)
    vent(right, FUSELAGE.frame(-0.1, 1.5, 0.03), 0.62, 0.24, 7, SECONDARY, SECONDARY)
    vent(right, FUSELAGE.frame(-1.55, 0.5, 0.035), 0.8, 0.22, 8, SECONDARY, SECONDARY)
    bolts(right, FUSELAGE, [(z, b) for z in (4.0, 3.1) for b in (0.18, 0.82)], 0.03, 0.018)
    # Raised armour beside the cockpit: a second layer over the shoulder
    plate(right, FUSELAGE, [(3.05, 1.16), (2.2, 1.12), (1.72, 1.3), (1.86, 1.52), (2.9, 1.52)], profile(0.085, 0.016),
          PRIMARY, tone=0.62, da=0.62)  # fmt: skip

    # Lettering
    decal(right, FUSELAGE, 3.45, 2.42, 0.62, 0.16, "rescue", DECAL_DARK, turn=90, lift=0.039)
    decal(right, FUSELAGE, 4.40, 1.45, 0.72, 0.30, "name", DECAL_DARK, turn=90, lift=0.036, steps=(3, 2))
    decal(right, FUSELAGE, 0.9, 2.5, 0.55, 0.2, "danger", DECAL_DARK, turn=90, lift=0.039)
    decal(right, FUSELAGE, 2.2, 4.4, 0.4, 0.2, "notes_b", DECAL_DARK, turn=90, lift=0.039)
    geo.add(right)
    geo.add(right.mirrored())

    # Belly: gear doors, keel plates
    def belly(bay, _facet):
        if bay in (3, 6):
            return {"code": SECONDARY, "height": 0.022, "split": 2, "tone": tone(0.3), "support": 0, "db": None}
        return {"code": SECONDARY, "height": 0.035, "tone": tone(0.3), "support": 0, "db": None}

    panel_grid(geo, FUSELAGE, seams, [5], belly, da=0.8)
    # Nose cap and the plates between the deck edges in front of the canopy
    prism(geo, [(7.02, -0.1), (7.02, 0.1), (7.42, 0.02), (7.42, -0.02)], 0.10, move(0, -0.09, 0), 0.02, BARE)

    def deck(bay, _facet):
        if bay in (4, 5):
            return None  # the canopy
        if bay == 3:
            return {"code": RUBBER, "height": 0.012, "tone": 0.5, "support": 0}  # cowl under the windscreen
        return {"code": RUBBER, "height": 0.036, "tone": 0.5}  # anti-glare panel

    panel_grid(geo, FUSELAGE, seams[:7], [11], deck, da=0.62)
    decal(geo, FUSELAGE, 5.62, 11.5, 0.16, 0.5, "chevrons", DECAL_ACCENT, lift=0.045)


# --- spine and tail -------------------------------------------------------------------------

SPINE = Loft(
    [
        (1.25, [(0.16, 1.36), (0.30, 1.24), (0.36, 0.98), (0.40, 0.70)]),
        (0.60, [(0.18, 1.45), (0.35, 1.30), (0.42, 1.00), (0.46, 0.72)]),
        (-0.80, [(0.17, 1.47), (0.36, 1.32), (0.44, 1.04), (0.48, 0.80)]),
        (-2.60, [(0.15, 1.38), (0.34, 1.24), (0.44, 0.98), (0.48, 0.74)]),
        (-4.60, [(0.13, 1.14), (0.31, 1.02), (0.42, 0.78), (0.46, 0.56)]),
        (-5.60, [(0.12, 0.94), (0.28, 0.84), (0.38, 0.64), (0.42, 0.44)]),
    ],
    bulge=[0.06, 0.05, 0.02, 0.0, 0.04],
)


def spine():
    geo = model.part("hull")
    skin(geo, SPINE, -0.035, 9, MACHINERY)
    seams = [seam(z, [0, 0.05, 0.16, 0.2], -1) for z in (1.2, 0.35, -0.75, -1.05, -2.3, -3.5, -4.55, -5.55)]

    def side(bay, facet):
        if bay == 2:
            return None  # open ring of machinery
        if facet == 0:
            return {"code": PRIMARY, "height": 0.04, "tone": tone(0.3)}
        return {"code": SECONDARY, "height": 0.035, "tone": tone(0.3), "cuts": {2: (0.12, 0.4)}}

    right = Geo()
    panel_grid(right, SPINE, seams, [0, 1], side, da=0.7)
    # The long neon lines that the player sees all the time
    for z0, z1 in ((0.95, -0.55), (-1.2, -2.95), (-3.1, -5.35)):
        neon(right, SPINE, z0, z1, 1.10, 0.04, height=0.055, da=0.7)
    for z in (-1.75, -2.9, -4.05):
        vent(right, SPINE.frame(z, 1.60, 0.03), 0.66, 0.17, 7, SECONDARY, SECONDARY)
    # Coolant lines in the open ring
    for dz in (0.0, 0.09, 0.18):
        pipe(right, [(*SPINE.points(np.array([-0.92 - dz * 0.6 + 0.05]), np.array([b]))[0][:2], -0.82 - dz)
                     for b in (0.0, 0.5, 1.0, 1.5, 2.0)], 0.024, 6, BARE if dz else HOT)  # fmt: skip
    geo.add(right)
    geo.add(right.mirrored())

    def top(bay, _facet):
        if bay == 2:
            return None
        return {"code": ACCENT, "height": 0.045, "tone": 0.5}

    panel_grid(geo, SPINE, seams, [7], top, da=0.7)
    # Antenna blade, sensor dome, air data probe
    prism(geo, [(-0.05, -0.0), (0.05, 0.0), (0.05, 0.02), (-0.05, 0.02)], 0.01, move(0, 1.5, 0.2), 0.002, BARE)
    prism(geo, [(0.0, 0.0), (0.62, 0.0), (0.34, 0.36), (0.12, 0.36)], 0.035,
          matrix(vec(0, 1.42, -3.6), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1)), 0.01, SECONDARY)  # fmt: skip
    port(geo, SPINE.frame(0.75, 7.5, 0.03), 0.10, BARE, inner=LENS, depth=0.012)

    # Stern: an armoured bulkhead with two small thrusters, heat exchangers and a light bar
    stern = Plane(matrix(vec(0, 0.05, -5.2), vec(-1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    plate(geo, stern, [(0.60, -0.42), (0.60, 0.42), (0.18, 0.80), (-0.12, 0.80), (-0.60, 0.46), (-0.60, -0.46),
                       (-0.12, -0.80), (0.18, -0.80)],
          [(0, -0.2, 0), (0, 0.10, 0.7), (0.02, 0.12, 1), (0.10, 0.12, 0), (0.12, 0.05, 0.4)], SECONDARY,
          codes=[PRIMARY, PRIMARY, PRIMARY, SECONDARY], fill_code=MACHINERY, tone=0.4)  # fmt: skip
    port(geo, stern.m @ move(0, 0.05, -0.17), 0.25, HOT, depth=0.16, height=0.18, sides=20, light=ENGINE)
    for x in (-0.40, 0.40):
        vent(geo, stern.m @ move(x, 0.06, -0.12), 0.52, 0.22, 7, SECONDARY, HOT, tilt=-32)
        light_strip(geo, stern, 0.24, 0.30, x - 0.12, x + 0.12, height=0.12, frame=0.012)
    for x in (-0.18, 0.18):
        port(geo, stern.m @ move(x, 0.05, -0.50), 0.06, BARE, inner=MACHINERY, sides=10)
    # Tail boom between the engines
    boom = Loft(
        [
            (-5.1, [(0.10, 0.90), (0.26, 0.78), (0.30, 0.52), (0.16, 0.42)]),
            (-6.1, [(0.08, 0.74), (0.18, 0.66), (0.20, 0.50), (0.10, 0.44)]),
            (-7.0, [(0.03, 0.58), (0.06, 0.55), (0.07, 0.48), (0.03, 0.45)]),
        ],
        bulge=0.04,
    )
    skin(geo, boom, -0.02, 5, MACHINERY)
    boom_seams = [seam(z, [0, 0.04, 0.1, 0.1], -1) for z in (-5.35, -5.95, -6.45, -6.98)]
    panel_grid(geo, boom, boom_seams, range(8),
               lambda bay, _f: {"code": (PRIMARY, SECONDARY, ACCENT)[bay], "height": 0.02, "tone": 0.5, "support": 0}, da=0.8)  # fmt: skip
    model.point("beacon_tail", (0, 0.52, -7.05), (0, 0, -1))
    lathe(geo, [(-0.05, 0.03), (0.0, 0.034), (0.03, 0.0)], look((0, 0.515, -7.0), (0, 0, -1)), 8, LAMP, emit=[1, 1, 1],
          cap=(False, False))  # fmt: skip


# --- cockpit and canopy ---------------------------------------------------------------------

CANOPY = Loft(
    [
        (4.45, [(0.03, 0.56), (0.08, 0.53), (0.13, 0.48), (0.15, 0.42)]),
        (3.90, [(0.13, 0.84), (0.26, 0.76), (0.34, 0.62), (0.36, 0.48)]),
        (3.10, [(0.20, 1.21), (0.38, 1.08), (0.47, 0.86), (0.49, 0.58)]),
        (2.20, [(0.22, 1.43), (0.42, 1.28), (0.52, 1.00), (0.54, 0.64)]),
        (1.30, [(0.20, 1.45), (0.39, 1.30), (0.48, 1.04), (0.51, 0.70)]),
        (0.95, [(0.19, 1.43), (0.37, 1.28), (0.45, 1.02), (0.48, 0.72)]),
    ],
    bulge=[0.09, 0.09, 0.05, 0.0, 0.09],
)


def canopy():
    frame = model.part("canopy")
    glass = model.glass_part("canopy")
    skin(glass, CANOPY, 0.0, 15, 0, z=(1.0, 4.36), sub=3, caps=True)
    step = 0.34

    def hoop(z0, z1, height, code, lean=0.0, reach=2.9):
        plate(frame, CANOPY, [(z0 + lean, -1 - reach), (z0, -1), (z0, 0), (z0 + lean, reach), (z1 + lean, reach),
                              (z1, 0), (z1, -1), (z1 + lean, -1 - reach)],
              [(0, -0.03, 0), (0, height - 0.01, 0.8), (0.01, height, 1)], code, db=step, tone=0.45)  # fmt: skip

    hoop(3.42, 3.32, 0.028, SECONDARY, lean=-0.30)
    hoop(2.16, 2.08, 0.026, SECONDARY, lean=0.05)
    hoop(1.16, 0.98, 0.045, PRIMARY, lean=0.0)
    # Sill along both sides, and the arch at the foot of the windscreen
    right = Geo()
    plate(right, CANOPY, [(4.40, 2.42), (3.2, 2.62), (1.0, 2.62), (1.0, 3.0), (4.40, 3.0)],
          profile(0.035, 0.01, support=0.0), SECONDARY, da=0.45, tone=0.4)  # fmt: skip
    for z in (2.9, 1.6):
        box(right, (0.05, 0.035, 0.16), CANOPY.frame(z, 2.80, 0.045), 0.008, BARE)
    frame.add(right)
    frame.add(right.mirrored())

    # Cockpit behind the dark glass: tub, seat, pilot, screens
    geo = model.part("hull")
    box(geo, (0.86, 0.10, 2.5), move(0, 0.70, 2.45), 0.02, RUBBER)
    box(geo, (0.42, 0.66, 0.12), move(0, 1.00, 1.62) @ rotate("x", -14), 0.03, RUBBER)
    box(geo, (0.26, 0.16, 0.10), move(0, 1.30, 1.55) @ rotate("x", -14), 0.03, SECONDARY)
    lathe(geo, [(-0.13, 0.05), (-0.09, 0.115), (0.0, 0.14), (0.08, 0.12), (0.13, 0.05)],
          move(0, 1.21, 1.84) @ UPRIGHT, 14, PRIMARY)  # helmet  # fmt: skip
    box(geo, (0.19, 0.10, 0.05), move(0, 1.205, 1.955), 0.02, LENS)
    box(geo, (0.40, 0.34, 0.22), move(0, 0.95, 1.86), 0.05, SECONDARY, tone=0.7)
    box(geo, (0.72, 0.30, 0.10), move(0, 0.86, 3.05) @ rotate("x", 24), 0.02, RUBBER)
    screens = Plane(move(0, 0.90, 2.985) @ rotate("x", 24) @ matrix(vec(0, 0, 0), vec(-1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    for x, w in ((-0.2, 0.13), (0.0, 0.2), (0.2, 0.13)):
        light_strip(geo, screens, -0.07, 0.07, x - w / 2, x + w / 2, code=STRIP, emit=0.35, height=0.012, frame=0.006)


# --- shoulder decks, intakes ----------------------------------------------------------------


def shoulders():
    """Leading-edge extensions over the intakes, and the channel beside the spine."""
    geo = Geo()
    deck = move(0, 0.20, 0)
    prism(geo, [(4.35, 0.92), (4.35, 1.0), (1.35, 2.42), (0.75, 2.92), (-0.55, 2.98), (-0.55, 1.0), (1.0, 0.96)],
          0.13, deck, 0.03, SECONDARY, tone=0.45, support=0.05)  # fmt: skip
    top = Plane(move(0, 0.265, 0))
    # Armour on the deck, with a painted leading edge
    plate(geo, top, [(3.75, 1.16), (1.62, 2.18), (1.62, 1.24), (3.2, 1.10)], profile(0.035), PRIMARY, tone=0.55)
    plate(geo, top, [(1.54, 2.20), (1.30, 2.34), (0.80, 2.78), (0.55, 2.78), (0.55, 1.62), (1.54, 1.62)],
          profile(0.035), PRIMARY, tone=0.42)  # fmt: skip
    plate(geo, top, [(1.54, 1.56), (0.55, 1.56), (0.55, 1.2), (1.54, 1.22)], profile(0.02), SECONDARY, tone=0.6)
    plate(geo, top, [(0.47, 2.78), (0.28, 2.80), (0.28, 1.2), (0.47, 1.2)], profile(0.045), ACCENT)
    decal(geo, top, 2.4, 1.50, 0.42, 0.21, "no_step", DECAL_DARK, turn=64, lift=0.039)
    # Channel floor between body and nacelle
    box(geo, (0.62, 0.10, 4.9), move(1.20, 0.30, -2.9), 0.02, MACHINERY)
    for x, y, r, code in ((1.10, 0.40, 0.045, BARE), (1.22, 0.38, 0.03, HOT), (1.31, 0.385, 0.035, RUBBER)):
        pipe(geo, [(x, y, -0.3), (x, y, -1.9), (x + 0.04, y + 0.05, -2.15), (x + 0.04, y + 0.05, -3.3), (x, y, -3.5),
                   (x, y, -5.0)], r, 8, code, smooth=1)  # fmt: skip
    for z in (-0.8, -1.6, -2.75, -4.1):
        box(geo, (0.42, 0.12, 0.10), move(1.21, 0.42, z), 0.015, SECONDARY)
    hull = model.part("hull")
    hull.add(geo)
    hull.add(geo.mirrored())


NX, NY = 2.10, 0.10


def _nacelle_section(cx, cy, w, h, round_):
    a, b = 0.62 - 0.21 * round_, 0.62 - 0.21 * round_
    return [(cx - w * a, cy + h), (cx + w * a, cy + h), (cx + w, cy + h * b), (cx + w, cy - h * b),
            (cx + w * a, cy - h), (cx - w * a, cy - h), (cx - w, cy - h * b), (cx - w, cy + h * b)]  # fmt: skip


NACELLE = Loft(
    [
        (0.35, _nacelle_section(2.10, -0.26, 0.84, 0.46, 0)),
        (-0.60, _nacelle_section(2.10, -0.16, 0.89, 0.60, 0.1)),
        (-1.80, _nacelle_section(NX, 0.02, 0.92, 0.82, 0.4)),
        (-3.10, _nacelle_section(NX, NY, 0.94, 0.93, 0.8)),
        (-4.60, _nacelle_section(NX, NY, 0.93, 0.93, 1)),
        (-5.60, _nacelle_section(NX, NY, 0.86, 0.86, 1)),
    ],
    half=False, bulge=0.085,
)  # fmt: skip


def engine():
    geo = Geo()
    # Core, open at the intake
    skin(geo, NACELLE, -0.035, 10, MACHINERY, z=(-5.6, -0.75))

    lines = [0.0, 0.0, 0.08, 0.08, 0.0, 0.0, 0.0, 0.0]

    def cut(z, k=1.0):
        return [z - s * k for s in lines]

    seams = [cut(0.22, 0), cut(-0.82), cut(-1.95), cut(-2.32), cut(-3.45), cut(-4.55), cut(-5.35, 0.5)]
    facets = range(0, 8)

    def style(bay, facet):
        if bay == 2:
            return None  # ring of open machinery
        if facet in (6,):
            return {"code": SECONDARY, "height": 0.03, "tone": 0.4}
        shade = tone(0.3)
        if bay == 5:
            return {"code": HOT, "height": 0.03, "tone": shade}
        if facet == 0:
            return {"code": PRIMARY, "height": 0.05, "tone": shade, "cuts": {1: (0.16, 0.22)}}
        if facet in (1, 7):
            return {"code": PRIMARY, "height": 0.045, "tone": shade}
        if facet == 2:
            if bay == 0:
                return {"code": SECONDARY, "height": 0.035, "tone": shade, "split": 2}
            return {"code": SECONDARY, "height": 0.04, "tone": shade}
        return {"code": SECONDARY, "height": 0.035, "tone": shade}

    # The section is not folded: seams index its own eight feature lines.
    _panel_grid_closed(geo, NACELLE, seams, facets, style)

    # Open ring: coils and a glowing seam
    for i, z in enumerate((-2.04, -2.14, -2.24)):
        ring = [tuple(NACELLE.points(np.array([z]), np.array([b]))[0]) for b in np.arange(0, 8.01, 0.5)]
        middle = np.array([NX, 0.05, z])
        pipe(geo, [middle + (np.array(p) - middle) * 0.985 for p in ring], 0.034, 6, (HOT, BARE, HOT)[i])

    # Neon on the outer and inner shoulder
    neon(geo, NACELLE, -2.45, -4.48, 2.16, 0.05, height=0.055)
    neon(geo, NACELLE, -2.45, -4.48, 7.60, 0.05, height=0.062)
    vent(geo, NACELLE.frame(-1.38, 0.5, 0.045), 0.74, 0.56, 8, SECONDARY, BARE)
    vent(geo, NACELLE.frame(-4.02, 0.5, 0.045), 0.66, 0.44, 7, SECONDARY, HOT)
    vent(geo, NACELLE.frame(-3.95, 2.5, 0.036), 0.62, 0.34, 7, SECONDARY, HOT)
    bolts(geo, NACELLE, [(z, b) for z in (-2.55, -3.25) for b in (0.12, 0.88)], 0.05, 0.022)
    bolts(geo, NACELLE, [(z, b) for z in (-2.6, -3.3) for b in (2.15, 2.85)], 0.04, 0.02)
    port(geo, NACELLE.frame(-2.95, 2.5, 0.036), 0.13, BARE, inner=MACHINERY)
    decal(geo, NACELLE, -0.42, 2.5, 0.9, 0.16, "hazard", DECAL_ACCENT, turn=90, lift=0.05, steps=(2, 1))

    # Torn-off spars: only seen when the wing is gone
    for z, length in ((-0.35, 0.72), (-1.55, 0.96), (-2.75, 0.62)):
        box(geo, (length, 0.16, 0.34), move(2.80 + length / 2, -0.06, z), 0.02, BARE, tone=0.2)
        pipe(geo, [(2.8, 0.0, z - 0.32), (2.95 + length * 0.5, -0.02, z - 0.34)], 0.045, 7, HOT)
    box(geo, (0.16, 0.20, 3.3), move(2.96, -0.06, -1.55), 0.03, MACHINERY)

    _intake(geo)
    _nozzle(geo)
    _fin(geo)
    _shear_intake(geo)

    model.part("engine_r").add(geo)
    model.part("engine_l").add(geo.mirrored())
    for side, x in (("r", 1), ("l", -1)):
        model.point(f"exhaust_{side}", (x * NX, NY, -6.45), (0, 0, -1), 0.62)
        model.point(f"smoke_engine_{side}", (x * (NX + 0.2), 1.05, -2.3), (0, 1, -0.4))
        model.point(f"beacon_fin_{side}", (x * 3.62, 2.36, -6.05), (x * 0.4, 1, 0))


def _panel_grid_closed(geo, loft, seams, facets, spec):
    for bay in range(len(seams) - 1):
        front, back = seams[bay], seams[bay + 1]
        for facet in facets:
            style = spec(bay, facet)
            if style is None:
                continue
            k, j = facet % loft.k, (facet + 1) % loft.k
            split = style.get("split", 1)
            for s in range(split):
                b0, b1 = facet + s / split, facet + (s + 1) / split
                f = [front[k] + (front[j] - front[k]) * t / split for t in (s, s + 1)]
                r = [back[k] + (back[j] - back[k]) * t / split for t in (s, s + 1)]
                polygon = [(f[0], b0), (f[1], b1), (r[1], b1), (r[0], b0)]
                if "cuts" in style:
                    polygon = cut_corners(polygon, style["cuts"])
                support = 0.035 if style["code"] == PRIMARY else 0
                plate(geo, loft, polygon, profile(style["height"], 0.010, support=support, gap=0.016), style["code"],
                      tone=style["tone"], da=0.62, db=0.5)  # fmt: skip


def _intake(geo):
    """Raked rectangular intake: lip, duct, compressor face."""
    isle = Geo.new_isle()
    bs = np.arange(0, 8, 0.5)

    def ring(z, inset, wear=0.0, scale=1.0):
        p, n = NACELLE.at(np.full(len(bs), z), bs)
        centre = p.mean(0)
        q = p - n * inset
        q = centre + (q - centre) * scale
        q[:, 2] = z
        return geo.verts(q, wear)

    rows = [
        ring(-0.78, 0.0), ring(0.20, 0.0, 0.0), ring(0.24, -0.035, 0.5), ring(0.40, -0.02, 1.0), ring(0.44, 0.03, 1.0),
        ring(0.40, 0.075, 0.6), ring(0.0, 0.10), ring(-0.9, 0.16),
    ]  # fmt: skip
    codes = [None, BARE, BARE, BARE, BARE, SECONDARY, RUBBER]
    for i, code in enumerate(codes):
        if code is not None:
            geo.strip(rows[i], rows[i + 1], code, isle, 0.5)
    geo.face(rows[-1], MACHINERY, isle)
    geo.face(rows[1], -1, isle)
    # Splitter vanes and the hub of the first compressor stage
    for x in (-0.42, 0.0, 0.42):
        box(geo, (0.035, 0.86, 0.75), move(NX + x, -0.24, -0.15), 0.01, BARE)
    box(geo, (1.5, 0.03, 0.6), move(NX, -0.24, -0.2), 0.008, BARE)
    # Boundary-layer plate between intake and fuselage
    box(geo, (0.05, 0.86, 1.1), move(1.20, -0.26, -0.05), 0.015, SECONDARY)


def _shear_intake(geo):
    """Rakes the intake: the upper lip reaches forward."""
    for i, p in enumerate(geo.v):
        t = np.clip((p[2] + 0.75) / 1.0, 0, 1)
        geo.v[i] = p + (0, 0, t * (p[1] + 0.05) * 0.75)


def _nozzle(geo):
    m = look((NX, NY, -5.35), (0, 0, -1))  # local z points aft
    # Collar with stiffening rings
    lathe(geo, [(-0.05, 0.80), (0.04, 0.885), (0.10, 0.895), (0.13, 0.86), (0.22, 0.86), (0.25, 0.89), (0.33, 0.885),
                (0.38, 0.80)], m, 32, codes=[SECONDARY, SECONDARY, BARE, MACHINERY, BARE, SECONDARY, SECONDARY],
          wear=[0, 1, 1, 0.3, 0.3, 1, 1, 0], cap=(False, False), tone=0.3)  # fmt: skip
    # Inner shell: from the collar over the lip into the chamber
    lathe(geo, [(0.30, 0.78), (0.70, 0.72), (1.16, 0.615), (1.18, 0.60), (1.15, 0.585), (0.80, 0.615), (0.42, 0.60),
                (0.24, 0.56)], m, 32, HOT, codes=[RUBBER, HOT, HOT, HOT, HOT, HOT, RUBBER],
          wear=[0, 0, 0.6, 1, 0.6, 0, 0, 0], cap=(False, False), tone=0.2)  # fmt: skip
    # Petals: overlapping plates that can open and close
    cone = Tube(lambda z: 0.835 - 0.215 * np.clip((z - 0.34) / 0.86, 0, 1) ** 1.3, m)
    for i in range(14):
        b0, b1 = i * 360 / 14 + 1.6, (i + 1) * 360 / 14 - 1.6
        low = i % 2
        plate(geo, cone, [(0.36, b0), (0.36, b1), (1.12, b1 - 1.2), (1.21, (b0 + b1) / 2), (1.12, b0 + 1.2)],
              profile(0.028 + 0.016 * low, 0.008, base=-0.012, support=0), HOT, da=0.30, db=None,
              tone=0.35 + 0.35 * low)  # fmt: skip
        if low:
            am = math.radians((b0 + b1) / 2)
            r = 0.885
            rod = m @ matrix(vec(math.cos(am) * r, math.sin(am) * r, 0.47), vec(-math.sin(am), math.cos(am), 0),
                             vec(math.cos(am), math.sin(am), 0), vec(0, 0, 1))  # fmt: skip
            box(geo, (0.05, 0.045, 0.30), rod, 0.008, BARE)
    # Fire: a hot ring between the wall and the plug, in front of it the flame holder
    lathe(geo, [(0.0, 0.565), (0.25, 0.565), (0.29, 0.47), (0.31, 0.34), (0.30, 0.20), (0.0, 0.20)], m, 32,
          codes=[HIDDEN, ENGINE, ENGINE, ENGINE, HIDDEN], emit=[0.1, 0.1, 0.42, 1.0, 0.7, 0.7],
          cap=(False, False))  # fmt: skip
    lathe(geo, [(0.10, 0.20), (0.36, 0.215), (0.46, 0.19), (0.66, 0.09), (0.74, 0.0)], m, 20, HOT,
          wear=[0, 0.2, 0.4, 0.2, 0], cap=(False, False), tone=0.15)  # fmt: skip
    lathe(geo, [(0.62, 0.600), (0.66, 0.590), (0.70, 0.600)], m, 32, ENGINE, emit=[0.2, 0.5, 0.2], cap=(False, False))
    lathe(geo, [(0.35, 0.375), (0.375, 0.40), (0.40, 0.375), (0.375, 0.35), (0.35, 0.375)], m, 24, HOT,
          cap=(False, False))  # fmt: skip
    for i in range(8):
        am = math.radians(i * 45 + 22.5)
        vane = m @ matrix(vec(math.cos(am) * 0.44, math.sin(am) * 0.44, 0.37), vec(-math.sin(am), math.cos(am), 0),
                          vec(math.cos(am), math.sin(am), 0), vec(0, 0, 1))  # fmt: skip
        box(geo, (0.028, 0.28, 0.05), vane, 0.006, HOT)


def _fin(geo):
    root, tip = vec(2.62, 0.86, 0), vec(3.62, 2.32, 0)
    span = tip - root
    up = unit(vec(-span[1], span[0], 0))
    fin = Foil(
        [
            (root + (0, 0, -2.45), root + (0, 0, -5.15), 0.17),
            (root + span * 0.45 + (0, 0, -3.62), root + span * 0.45 + (0, 0, -5.55), 0.12),
            (tip + (0, 0, -5.00), tip + (0, 0, -6.15), 0.07),
        ],
        up=up,
    )
    _foil_core(geo, fin, 8)
    for surface, outer in ((fin.top, False), (fin.bottom, True)):
        panels = [
            ([(0.06, 0.02), (0.94, 0.02), (0.94, 0.17), (0.06, 0.17)], BARE, 0.014),
            ([(1.04, 0.02), (1.94, 0.02), (1.94, 0.20), (1.04, 0.17)], BARE, 0.012),
            ([(0.06, 0.19), (0.94, 0.19), (0.94, 0.74), (0.06, 0.74)], PRIMARY, 0.022),
            ([(1.03, 0.19), (1.42, 0.20), (1.52, 0.74), (1.03, 0.74)], PRIMARY, 0.018),
            ([(1.46, 0.21), (1.94, 0.22), (1.94, 0.74), (1.56, 0.74)], ACCENT, 0.018),
            ([(0.10, 0.77), (0.94, 0.77), (0.94, 0.97), (0.10, 0.97)], SECONDARY, 0.016),
            ([(1.04, 0.77), (1.80, 0.77), (1.80, 0.97), (1.04, 0.97)], SECONDARY, 0.014),
        ]
        for polygon, code, height in panels:
            plate(geo, surface, polygon, profile(height, 0.008, base=-0.02, support=0, gap=0.008), code, db=0.27,
                  tone=tone(0.3))  # fmt: skip
        decal(geo, surface, 0.52, 0.47, 0.84, 0.46, "number", DECAL_DARK, turn=0, lift=0.027, steps=(2, 1))
        del outer
    # Root fairing and the strip on the trailing edge, seen from behind
    prism(geo, [(-2.2, 2.52), (-2.6, 2.44), (-5.1, 2.46), (-5.35, 2.56), (-5.1, 2.76), (-2.6, 2.74)], 0.22,
          move(0, 0.86, 0) @ rotate("z", 0), 0.04, SECONDARY)  # fmt: skip
    a, b = fin.top.points(np.array([0.25, 0.98]), np.array([1.0, 1.0]))
    _edge_light(geo, a, b, up, 0.075)
    a, b = fin.top.points(np.array([1.02, 1.72]), np.array([1.0, 1.0]))
    _edge_light(geo, a, b, up, 0.065)
    # Tip cap
    cap = matrix(tip, up, unit(span), vec(0, 0, 1))
    prism(geo, [(-4.86, 0), (-5.0, -0.05), (-6.2, -0.045), (-6.32, 0), (-6.2, 0.045), (-5.0, 0.05)], 0.07, cap, 0.015,
          SECONDARY)  # fmt: skip


def _edge_light(geo, a, b, side, width):
    """Light bar along a trailing edge from a to b, facing aft."""
    along = unit(b - a)
    out = unit(np.cross(side, along))
    if out[2] > 0:
        out = -out
    middle, length = (a + b) / 2, np.linalg.norm(b - a)
    base = Plane(matrix(middle + out * 0.005, np.cross(out, along), out, along))
    light_strip(geo, base, -length / 2, length / 2, -width / 2, width / 2, height=0.03, frame=0.008)


def _foil_core(geo, foil, steps, code=MACHINERY):
    """Closed body of a foil, a little inside its surface."""
    chords = np.array([0, 0.03, 0.12, 0.3, 0.5, 0.75, 1.0])
    isle = Geo.new_isle()
    rings = []
    for a in np.linspace(0, foil.count - 1, (foil.count - 1) * max(1, steps // 4) + 1):
        aa = np.full(len(chords), a)
        up = foil.top.points(aa, chords)
        down = foil.bottom.points(aa, chords)
        rings.append(geo.verts(np.concatenate([up, down[::-1]])))
    for i in range(len(rings) - 1):
        geo.strip(rings[i], rings[i + 1], code, isle, 0.3)
    geo.face(rings[0], code, isle, 0.3)
    geo.face(rings[-1], code, isle, 0.3)


# --- wings ----------------------------------------------------------------------------------

WING = Foil(
    [
        ((2.70, -0.05, 1.25), (2.70, -0.05, -4.25), 0.40),
        ((4.55, -0.17, -0.92), (4.55, -0.17, -3.72), 0.27),
        ((6.20, -0.32, -0.38), (6.20, -0.32, -4.45), 0.15),
    ],
)


def wing():
    geo = Geo()
    _foil_core(geo, WING, 8)
    top = [
        # leading edge
        ([(0.06, 0.012), (0.48, 0.012), (0.48, 0.12), (0.06, 0.12)], SECONDARY, 0.02),
        ([(0.50, 0.012), (0.985, 0.012), (0.985, 0.14), (0.50, 0.12)], SECONDARY, 0.02),
        ([(1.015, 0.012), (1.50, 0.012), (1.50, 0.13), (1.015, 0.14)], SECONDARY, 0.018),
        ([(1.52, 0.012), (1.97, 0.012), (1.97, 0.12), (1.52, 0.13)], SECONDARY, 0.018),
        # main panels
        ([(0.10, 0.135), (0.60, 0.135), (0.60, 0.42), (0.10, 0.42)], PRIMARY, 0.034),
        ([(0.10, 0.435), (0.52, 0.435), (0.52, 0.735), (0.10, 0.735)], PRIMARY, 0.026),
        ([(0.54, 0.435), (0.985, 0.435), (0.985, 0.735), (0.54, 0.735)], PRIMARY, 0.032),
        ([(0.62, 0.135), (0.985, 0.155), (0.985, 0.42), (0.62, 0.42)], PRIMARY, 0.032),
        ([(1.015, 0.155), (1.24, 0.15), (1.36, 0.735), (1.015, 0.735)], PRIMARY, 0.030),
        ([(1.255, 0.15), (1.50, 0.145), (1.62, 0.735), (1.375, 0.735)], ACCENT, 0.030),
        ([(1.515, 0.145), (1.95, 0.135), (1.95, 0.735), (1.635, 0.735)], PRIMARY, 0.026),
        # control surfaces
        ([(0.16, 0.765), (0.985, 0.765), (0.985, 0.985), (0.16, 0.985)], SECONDARY, 0.022),
        ([(1.02, 0.765), (1.50, 0.765), (1.50, 0.985), (1.02, 0.985)], SECONDARY, 0.020),
        ([(1.53, 0.765), (1.93, 0.765), (1.93, 0.985), (1.53, 0.985)], SECONDARY, 0.020),
    ]
    for side, surface in ((1, WING.top), (-1, WING.bottom)):
        for polygon, code, height in top:
            if side < 0 and code == PRIMARY:  # dark underside
                code = SECONDARY
            support = 0.03 if side > 0 and code != SECONDARY else 0
            plate(geo, surface, polygon, profile(height, 0.009, base=-0.03, support=support, gap=0.010), code,
                  da=0.25 if support else None, db=0.24 if side > 0 else 0.4,
                  tone=tone(0.35))  # fmt: skip
    # Hinge line actuators
    for a in (0.35, 0.8, 1.25, 1.7):
        m = WING.top.frame(a, 0.75, 0.012)
        box(geo, (0.34, 0.05, 0.07), m, 0.012, BARE)
    for a in (0.5, 1.12, 1.62):
        m = WING.bottom.frame(a, 0.70, 0.03)
        box(geo, (0.62, 0.09, 0.08), m, 0.02, SECONDARY, taper=0.02)
    # Neon across the chord beside the accent stripe, and along the flap
    light_strip(geo, WING.top, 0.984, 1.016, 0.17, 0.72, height=0.04, frame=0.010, db=0.17)
    decal(geo, WING.top, 0.77, 0.575, 0.78, 0.48, "number", DECAL_DARK, turn=90, lift=0.036, steps=(2, 3))
    decal(geo, WING.top, 0.80, 0.30, 0.5, 0.5, "emblem", DECAL_ACCENT, turn=90, lift=0.036, trim=(0.25, 0, 0.75, 1),
          steps=(2, 2))  # fmt: skip
    decal(geo, WING.top, 1.78, 0.24, 0.42, 0.2, "no_step", DECAL_DARK, turn=90, lift=0.030)
    decal(geo, WING.top, 0.45, 0.875, 0.5, 0.2, "notes_c", DECAL_DARK, turn=90, lift=0.026)
    bolts(geo, WING.top, [(a, b) for a in (0.14, 0.56) for b in (0.16, 0.395)], 0.034, 0.02)
    bolts(geo, WING.top, [(a, b) for a in (0.58, 0.95) for b in (0.46, 0.71)], 0.031, 0.02)
    vent(geo, WING.top.frame(0.31, 0.59, 0.026) @ rotate("y", 90), 0.80, 0.30, 8, SECONDARY, SECONDARY)
    a, b = WING.top.points(np.array([1.06, 1.92]), np.array([1.0, 1.0]))
    _edge_light(geo, a - (0, 0.01, 0), b - (0, 0.01, 0), vec(0, 1, 0), 0.06)

    _tip(geo)
    _gun(geo)
    model.part("wing_r").add(geo)
    model.part("wing_l").add(geo.mirrored())
    for side, x in (("r", 1), ("l", -1)):
        model.point(f"muzzle_{side}", (x * 3.9, -0.45, 2.2), (0, 0, 1))
        model.point(f"beacon_wing_{side}", (x * 6.44, 0.98, -4.55), (x, 0.3, -0.3))
        model.point(f"smoke_wing_{side}", (x * 4.4, 0.05, -2.6), (0, 1, -0.4))


def _tip(geo):
    """Blade at the wing tip with an upper and a lower winglet."""
    blade = Loft(
        [
            (1.15, [(0.015, 0.02), (0.03, 0.0), (0.03, -0.01), (0.015, -0.03)]),
            (0.30, [(0.05, 0.10), (0.10, 0.04), (0.10, -0.05), (0.05, -0.10)]),
            (-1.2, [(0.07, 0.15), (0.14, 0.06), (0.14, -0.07), (0.07, -0.14)]),
            (-3.6, [(0.07, 0.14), (0.13, 0.06), (0.13, -0.07), (0.07, -0.14)]),
            (-4.75, [(0.04, 0.07), (0.07, 0.03), (0.07, -0.04), (0.04, -0.07)]),
        ],
        bulge=0.05, m=move(6.30, -0.33, 0),
    )  # fmt: skip
    skin(geo, blade, -0.015, 7, MACHINERY)
    seams = [seam(z, [0, 0.05, 0.05, 0], -1) for z in (1.12, 0.2, -1.0, -2.3, -3.6, -4.72)]
    codes = (BARE, ACCENT, PRIMARY, SECONDARY, PRIMARY)
    panel_grid(geo, blade, seams, range(8), lambda bay, _f: {"code": codes[bay], "height": 0.018, "tone": 0.5, "support": 0},
               gap=0.008, da=0.9)  # fmt: skip
    light_strip(geo, blade, -1.1, -2.2, 1.25, 1.75, height=0.035, frame=0.01, da=0.9)
    for root, tip, chord, tip_chord, sweep in (
        (vec(6.33, -0.22, -2.55), vec(6.47, 0.98, 0), 1.75, 0.75, 1.35),
        (vec(6.33, -0.44, -2.95), vec(6.40, -1.18, 0), 1.3, 0.6, 0.8),
    ):
        span = vec(tip[0] - root[0], tip[1] - root[1], 0)
        up = unit(vec(-span[1], span[0], 0)) * (1 if span[1] > 0 else -1)
        lead = tip + (0, 0, root[2] - sweep)
        foil = Foil([(root, root + (0, 0, -chord), 0.10), (lead, lead + (0, 0, -tip_chord), 0.05)], up=up)
        _foil_core(geo, foil, 4)
        for surface in (foil.top, foil.bottom):
            for polygon, code in (
                ([(0.10, 0.02), (0.97, 0.02), (0.97, 0.20), (0.10, 0.17)], BARE),
                ([(0.10, 0.19), (0.56, 0.21), (0.48, 0.96), (0.10, 0.96)], PRIMARY),
                ([(0.59, 0.21), (0.97, 0.22), (0.97, 0.96), (0.51, 0.96)], ACCENT),
            ):
                plate(geo, surface, polygon, profile(0.014, 0.006, base=-0.02, support=0, gap=0.006), code,
                      db=0.4, tone=tone(0.3))  # fmt: skip
        a, b = foil.top.points(np.array([0.12, 0.96]), np.array([1.0, 1.0]))
        _edge_light(geo, a, b, up, 0.07)


def _gun(geo):
    """Pulse cannon in a pod under the wing. The muzzle is at (3.9, -0.45, 2.2)."""
    x, y = 3.9, -0.45
    pod = Loft(
        [
            (0.95, [(0.09, 0.10), (0.15, 0.05), (0.15, -0.08), (0.08, -0.13)]),
            (0.45, [(0.12, 0.15), (0.20, 0.07), (0.20, -0.12), (0.10, -0.20)]),
            (-1.4, [(0.13, 0.17), (0.22, 0.08), (0.22, -0.14), (0.11, -0.23)]),
            (-2.6, [(0.08, 0.10), (0.13, 0.05), (0.13, -0.07), (0.07, -0.12)]),
        ],
        bulge=0.05, m=move(x, y - 0.02, 0),
    )  # fmt: skip
    skin(geo, pod, -0.02, 6, MACHINERY)
    seams = [seam(z, [0, 0.04, 0.10, 0.12], -1) for z in (0.92, 0.32, -0.55, -0.72, -1.7, -2.55)]
    codes = (BARE, PRIMARY, None, SECONDARY, SECONDARY)

    def style(bay, _facet):
        return None if codes[bay] is None else {"code": codes[bay], "height": 0.024, "tone": tone(0.3), "support": 0}

    panel_grid(geo, pod, seams, range(8), style, gap=0.01, da=0.8)
    # Pylon
    prism(geo, [(0.05, -0.05), (0.2, 0.0), (0.05, 0.05), (-1.9, 0.05), (-2.1, 0.0), (-1.9, -0.05)], 0.34,
          move(x, -0.24, 0), 0.02, SECONDARY)  # fmt: skip
    # Barrel: shroud with cooling rings, bore, muzzle brake
    m = look((x, y, 0.9), (0, 0, 1))
    rings = [(-0.1, 0.085), (0.10, 0.085)]
    wear = [0.2, 0.2]
    for i in range(5):
        z = 0.12 + i * 0.085
        rings += [(z, 0.105), (z + 0.045, 0.105), (z + 0.05, 0.08)]
        wear += [1, 1, 0.1]
    rings += [(0.80, 0.072), (1.02, 0.068), (1.04, 0.10), (1.27, 0.092), (1.30, 0.075), (1.30, 0.05), (1.12, 0.045)]
    wear += [0.2, 0.2, 1, 0.8, 1, 0.8, 0]
    codes = [BARE] * (len(rings) - 2) + [RUBBER]
    lathe(geo, rings, m, 14, codes=codes, wear=wear, cap=(False, True), tone=0.35)
    for s in (-1, 1):
        box(geo, (0.022, 0.06, 0.95), move(x + s * 0.115, y, 1.15), 0.006, SECONDARY)
        light_strip(geo, Plane(matrix(vec(x + s * 0.126, y, 1.15), vec(0, 1, 0), vec(s, 0, 0), vec(0, 0, 1))),
                    -0.36, 0.36, -0.016, 0.016, height=0.008, frame=0.004)  # fmt: skip


# --- chin gun and missile racks -------------------------------------------------------------


def weapons():
    geo = model.part("weapons")
    pod = Loft(
        [
            (5.95, [(0.10, 0.08), (0.17, 0.02), (0.16, -0.08), (0.07, -0.15)]),
            (5.30, [(0.17, 0.18), (0.29, 0.06), (0.28, -0.12), (0.13, -0.24)]),
            (4.20, [(0.19, 0.24), (0.33, 0.10), (0.32, -0.12), (0.15, -0.26)]),
            (3.25, [(0.12, 0.16), (0.20, 0.08), (0.18, -0.04), (0.09, -0.10)]),
        ],
        bulge=0.06, m=move(0, -0.66, 0),
    )  # fmt: skip
    skin(geo, pod, -0.025, 7, MACHINERY)
    seams = [seam(z, [0, 0.05, 0.12, 0.14], -1) for z in (5.9, 5.45, 4.75, 4.60, 3.85, 3.3)]
    codes = (BARE, SECONDARY, None, PRIMARY, SECONDARY)

    def style(bay, _facet):
        return None if codes[bay] is None else {"code": codes[bay], "height": 0.028, "tone": tone(0.3), "support": 0}

    panel_grid(geo, pod, seams, range(8), style, gap=0.012, da=0.8)
    # Sensor eye
    m = look((0, -0.74, 5.90), (0, -0.25, 1))
    lathe(geo, [(-0.10, 0.12), (0.06, 0.125), (0.09, 0.115), (0.09, 0.095)], m, 18, BARE, wear=[0, 1, 1, 0.5],
          cap=(False, False))  # fmt: skip
    lathe(geo, [(0.02, 0.10), (0.075, 0.095), (0.115, 0.06), (0.13, 0.0)], m, 18, LENS, cap=(False, False))
    # Twin barrels
    for s in (-1, 1):
        x = s * 0.17
        barrel = look((x, -0.60, 5.45), (0, 0, 1))
        lathe(geo, [(0, 0.065), (0.38, 0.065), (0.40, 0.045), (0.80, 0.042), (0.81, 0.06), (0.95, 0.056), (0.96, 0.034),
                    (0.86, 0.03)], barrel, 10, codes=[SECONDARY, BARE, BARE, BARE, BARE, BARE, RUBBER],
              wear=[0.3, 1, 0.4, 0.3, 1, 1, 1, 0], cap=(False, True), tone=0.35)  # fmt: skip
    model.point("muzzle_nose", (0, -0.6, 6.42), (0, 0, 1))

    # Missile boxes under the intakes: four tubes each
    rack = Geo()
    cx, cy = 2.4, -0.95
    box(rack, (0.62, 0.44, 2.0), move(cx, cy, -0.52), 0.035, SECONDARY, tone=0.45)
    lid = Plane(move(cx, cy - 0.22, -0.5) @ rotate("z", 180))
    for z0, z1, code in ((-0.95, -0.35, PRIMARY), (-0.31, 0.25, PRIMARY), (0.29, 0.93, SECONDARY)):
        plate(rack, lid, [(z0, -0.27), (z1, -0.27), (z1, 0.27), (z0, 0.27)], profile(0.02, 0.008), code, tone=tone(0.3))
    for s in (-1, 1):
        wall = Plane(matrix(vec(cx + s * 0.31, cy, -0.5), vec(0, -s, 0), vec(s, 0, 0), vec(0, 0, 1)))
        plate(rack, wall, [(-0.9, -0.17), (0.7, -0.17), (0.9, 0.0), (0.9, 0.17), (-0.9, 0.17)], profile(0.02, 0.008),
              PRIMARY, tone=0.55)  # fmt: skip
        decal(rack, wall, 0.35, 0.0, 0.62, 0.22, "danger", DECAL_DARK, turn=90 * s, lift=0.025)
    face = Plane(matrix(vec(cx, cy, 0.48), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0)))
    plate(rack, face, [(-0.2, -0.29), (0.2, -0.29), (0.2, 0.29), (-0.2, 0.29)], profile(0.03, 0.01), BARE, tone=0.3)
    for dx in (-0.145, 0.145):
        for dy in (-0.098, 0.098):
            tube = matrix(vec(cx + dx, cy + dy, 0.51), vec(1, 0, 0), vec(0, 0, 1), vec(0, -1, 0))
            port(rack, tube, 0.088, SECONDARY, depth=0.10, height=0.02, sides=14)
            lathe(rack, [(-0.10, 0.055), (-0.03, 0.045), (0.02, 0.0)], tube @ UPRIGHT, 10, ACCENT, cap=(False, False))
    geo.add(rack)
    geo.add(rack.mirrored())
    model.point("muzzle_missile_r", (2.4, -0.9, 0.55), (0, 0, 1))
    model.point("muzzle_missile_l", (-2.4, -0.9, 0.55), (0, 0, 1))


fuselage()
spine()
canopy()
shoulders()
engine()
wing()
weapons()
model.point("smoke_hull", (0, 1.3, -1.0), (0, 1, -0.4))
model.finish()
