"""Assemblies that the player's hulls share: wing cores, light bars, nozzles, barrels, cockpits.

Everything works in game space, see shipkit.
"""

import math

import numpy as np
from shipkit import (
    BARE, ENGINE, HIDDEN, HOT, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP, UPRIGHT, Geo, Plane, Tube, box, cut_corners, lathe,
    light_strip, matrix, move, pipe, plate, profile, rotate, unit, vec,
)  # fmt: skip


def foil_core(geo, foil, steps, code=MACHINERY):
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


def edge_light(geo, a, b, side, width):
    """Light bar along a trailing edge from a to b, facing aft."""
    along = unit(b - a)
    out = unit(np.cross(side, along))
    if out[2] > 0:
        out = -out
    middle, length = (a + b) / 2, np.linalg.norm(b - a)
    base = Plane(matrix(middle + out * 0.005, np.cross(out, along), out, along))
    light_strip(geo, base, -length / 2, length / 2, -width / 2, width / 2, height=0.03, frame=0.008)


def panel_ring(geo, loft, seams, facets, spec, da=0.62, db=0.5):
    """`panel_grid` for lofts whose section is not mirrored: seams index all their feature lines."""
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
                support = style.get("support", 0.035 if style["code"] == PRIMARY else 0)
                plate(geo, loft, polygon, profile(style["height"], style.get("bevel", 0.010), support=support, gap=0.016), style["code"],
                      tone=style["tone"], da=da, db=db)  # fmt: skip


def nozzle(geo, m, petals=14, sides=32, fine=True):
    """Round nozzle with overlapping petals; `m` looks aft and may be scaled. Radius 0.6 at scale 1.
    Small ones do without the rods and with fewer vanes (`fine=False`)."""
    # Collar with stiffening rings
    lathe(geo, [(-0.05, 0.80), (0.04, 0.885), (0.10, 0.895), (0.13, 0.86), (0.22, 0.86), (0.25, 0.89), (0.33, 0.885),
                (0.38, 0.80)], m, sides, codes=[SECONDARY, SECONDARY, BARE, MACHINERY, BARE, SECONDARY, SECONDARY],
          wear=[0, 1, 1, 0.3, 0.3, 1, 1, 0], cap=(False, False), tone=0.3)  # fmt: skip
    # Inner shell: from the collar over the lip into the chamber
    lathe(geo, [(0.30, 0.78), (0.70, 0.72), (1.16, 0.615), (1.18, 0.60), (1.15, 0.585), (0.80, 0.615), (0.42, 0.60),
                (0.24, 0.56)], m, sides, HOT, codes=[RUBBER, HOT, HOT, HOT, HOT, HOT, RUBBER],
          wear=[0, 0, 0.6, 1, 0.6, 0, 0, 0], cap=(False, False), tone=0.2)  # fmt: skip
    # Petals: overlapping plates that can open and close
    cone = Tube(lambda z: 0.835 - 0.215 * np.clip((z - 0.34) / 0.86, 0, 1) ** 1.3, m)
    for i in range(petals):
        b0, b1 = i * 360 / petals + 1.6, (i + 1) * 360 / petals - 1.6
        low = i % 2
        plate(geo, cone, [(0.36, b0), (0.36, b1), (1.12, b1 - 1.2), (1.21, (b0 + b1) / 2), (1.12, b0 + 1.2)],
              profile(0.028 + 0.016 * low, 0.008, base=-0.012, support=0), HOT, da=0.30, db=None,
              tone=0.35 + 0.35 * low)  # fmt: skip
        if low and fine:
            am = math.radians((b0 + b1) / 2)
            r = 0.885
            rod = m @ matrix(vec(math.cos(am) * r, math.sin(am) * r, 0.47), vec(-math.sin(am), math.cos(am), 0),
                             vec(math.cos(am), math.sin(am), 0), vec(0, 0, 1))  # fmt: skip
            box(geo, (0.05, 0.045, 0.30), rod, 0.008, BARE)
    # Fire: a hot ring between the wall and the plug, in front of it the flame holder
    lathe(geo, [(0.0, 0.565), (0.25, 0.565), (0.29, 0.47), (0.31, 0.34), (0.30, 0.20), (0.0, 0.20)], m, sides,
          codes=[HIDDEN, ENGINE, ENGINE, ENGINE, HIDDEN], emit=[0.1, 0.1, 0.42, 1.0, 0.7, 0.7],
          cap=(False, False))  # fmt: skip
    lathe(geo, [(0.10, 0.20), (0.36, 0.215), (0.46, 0.19), (0.66, 0.09), (0.74, 0.0)], m, 20 if fine else 12, HOT,
          wear=[0, 0.2, 0.4, 0.2, 0], cap=(False, False), tone=0.15)  # fmt: skip
    lathe(geo, [(0.62, 0.600), (0.66, 0.590), (0.70, 0.600)], m, sides, ENGINE, emit=[0.2, 0.5, 0.2], cap=(False, False))
    lathe(geo, [(0.35, 0.375), (0.375, 0.40), (0.40, 0.375), (0.375, 0.35), (0.35, 0.375)], m, 24 if fine else 16, HOT,
          cap=(False, False))  # fmt: skip
    vanes = 8 if fine else 5
    for i in range(vanes):
        am = math.radians(i * 360 / vanes + 22.5)
        vane = m @ matrix(vec(math.cos(am) * 0.44, math.sin(am) * 0.44, 0.37), vec(-math.sin(am), math.cos(am), 0),
                          vec(math.cos(am), math.sin(am), 0), vec(0, 0, 1))  # fmt: skip
        box(geo, (0.028, 0.28, 0.05), vane, 0.006, HOT)


def cockpit(geo, lift=0.0, shift=0.0):
    """Tub, seat, pilot and screens behind the dark glass, as in the interceptor; moved up and forward."""
    at = move(0, lift, shift)
    box(geo, (0.86, 0.10, 2.5), at @ move(0, 0.70, 2.45), 0.02, RUBBER)
    box(geo, (0.42, 0.66, 0.12), at @ move(0, 1.00, 1.62) @ rotate("x", -14), 0.03, RUBBER)
    box(geo, (0.26, 0.16, 0.10), at @ move(0, 1.30, 1.55) @ rotate("x", -14), 0.03, SECONDARY)
    lathe(geo, [(-0.13, 0.05), (-0.09, 0.115), (0.0, 0.14), (0.08, 0.12), (0.13, 0.05)],
          at @ move(0, 1.21, 1.84) @ UPRIGHT, 14, PRIMARY)  # helmet  # fmt: skip
    box(geo, (0.19, 0.10, 0.05), at @ move(0, 1.205, 1.955), 0.02, LENS)
    box(geo, (0.40, 0.34, 0.22), at @ move(0, 0.95, 1.86), 0.05, SECONDARY, tone=0.7)
    box(geo, (0.72, 0.30, 0.10), at @ move(0, 0.86, 3.05) @ rotate("x", 24), 0.02, RUBBER)
    screens = Plane(at @ move(0, 0.90, 2.985) @ rotate("x", 24) @ matrix(vec(0, 0, 0), vec(-1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
    for x, w in ((-0.2, 0.13), (0.0, 0.2), (0.2, 0.13)):
        light_strip(geo, screens, -0.07, 0.07, x - w / 2, x + w / 2, code=STRIP, emit=0.35, height=0.012, frame=0.006)


def cannon(geo, m, length, radius, sides=14, rings=5, brake=True):
    """Gun barrel along z of `m`: cooling rings, bore, muzzle brake."""
    k = radius / 0.085
    section, wear = [(-0.1, 0.085 * k), (0.06, 0.085 * k)], [0.2, 0.2]
    pitch = min(0.085 * k, (length * 0.45) / max(rings, 1))
    for i in range(rings):
        z = 0.10 + i * pitch
        section += [(z, 0.105 * k), (z + pitch * 0.53, 0.105 * k), (z + pitch * 0.60, 0.08 * k)]
        wear += [1, 1, 0.1]
    end = length
    section += [(end - 0.34 * k, 0.070 * k), (end - 0.27 * k, 0.066 * k)]
    wear += [0.2, 0.2]
    if brake:
        section += [(end - 0.26 * k, 0.10 * k), (end - 0.03 * k, 0.092 * k)]
        wear += [1, 0.8]
    section += [(end, 0.075 * k), (end, 0.05 * k), (end - 0.18 * k, 0.045 * k)]
    wear += [1, 0.8, 0]
    lathe(geo, section, m, sides, codes=[BARE] * (len(section) - 2) + [RUBBER], wear=wear, cap=(False, True), tone=0.35)


def cables(geo, paths, radius=0.03, code=BARE, sides=6):
    for path in paths:
        pipe(geo, path, radius, sides, code, smooth=1)
