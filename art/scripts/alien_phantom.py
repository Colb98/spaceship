"""Builds the alien phantom: a stealth hunter like a manta.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_phantom.py

One smooth, flat body between two sickle wings of overlapping blades; horns on both sides of a
slit that spits the plasma blade; a whip for a tail. From the front it is a thin line, from
above a manta. Its lights are only seams, and the `alienPhantom` paint keeps them nearly dark:
the game raises `setStripGlow` when it strikes. Zones: hull, wing_l, wing_r.
"""

import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Blade, Sweep, blade, core, seam_light, shells  # noqa: E402
from shipkit import (  # noqa: E402
    ENGINE, HIDDEN, HORN, LENS, MACHINERY, SHELL, SINEW, STRIP, Curve, Geo, Model, lathe, look, plate, vec,
)  # fmt: skip

model = Model("alien_phantom")
rng = np.random.default_rng(21)

# --- body -----------------------------------------------------------------------------------

hull = model.part("hull")
body = Sweep(
    [
        ((0, 0.02, 5.6), 0.62, 0.26),
        ((0, 0.10, 4.5), 1.18, 0.52),
        ((0, 0.20, 2.8), 1.62, 0.86),
        ((0, 0.24, 0.9), 1.72, 1.02),
        ((0, 0.20, -1.2), 1.46, 0.92),
        ((0, 0.10, -3.2), 0.98, 0.66),
        ((0, 0.02, -4.9), 0.52, 0.40),
    ],
    keel=1.55,
)
core(hull, body, 14, 10, 0.86, code=MACHINERY)
shells(hull, body, [0.0, 0.20, 0.43, 0.66, 0.86, 1.0], count=22, flare=0.045, rng=rng, lip=0.03, tuck=0.10)
# Long lancet plates run over the joints: spine, flanks, keel
for b, a0, a1, w, code, h in (
    (0.25, 0.06, 0.62, 0.030, SHELL, 0.17), (0.25, 0.55, 0.97, 0.034, SHELL, 0.13),
    (0.168, 0.10, 0.74, 0.030, SHELL, 0.09), (0.332, 0.10, 0.74, 0.030, SHELL, 0.09),
    (0.75, 0.10, 0.60, 0.050, SHELL, 0.12), (0.75, 0.52, 0.95, 0.045, SHELL, 0.09),
):  # fmt: skip
    ts = np.linspace(0, 1, 9)
    wide = w * np.sin(np.pi * ts**0.8) ** 0.7
    right = [(a0 + (a1 - a0) * t, b + x) for t, x in zip(ts, wide)]
    left = [(a0 + (a1 - a0) * t, b - x) for t, x in zip(ts[-2:0:-1], wide[-2:0:-1])]
    plate(hull, body, right + left, [(0, -0.12, 0), (0, h * 0.45, 0.4), (0.05, h, 0.6)], code, da=0.09, tone=0.35 + 0.3 * rng.random())
for s in (1, -1):
    seam_light(hull, body, [(a, 0.25 + s * (0.052 + 0.012 * np.sin(a * 9))) for a in np.linspace(0.12, 0.80, 14)], 0.05, 0.9, lift=0.05)

# Head: two horns around the slit, brow plates that overlap them, a row of pits for eyes
for s in (1, -1):
    horn = Blade(
        [
            ((s * 0.55, -0.02, 5.0), (s * 1.45, 0.02, 3.7), 0.62),
            ((s * 0.72, -0.06, 6.3), (s * 1.42, -0.02, 5.3), 0.46),
            ((s * 0.66, -0.12, 7.3), (s * 1.14, -0.10, 6.6), 0.28),
            ((s * 0.36, -0.20, 8.2), (s * 0.44, -0.20, 8.05), 0.03),
        ],
        keel=1.1,
    )  # fmt: skip
    core(hull, horn, 10, 6, 0.8)
    shells(hull, horn, [0.0, 0.34, 0.66, 1.0], count=12, flare=0.05, rng=rng, lip=0.04)
    seam_light(hull, horn, [(a, 0.02) for a in np.linspace(0.18, 0.86, 8)], 0.05, 1.0, lift=0.03)
    brow = Blade(
        [((s * 0.10, 0.52, 3.6), (s * 1.30, 0.40, 2.7), 0.26), ((s * 0.20, 0.50, 4.9), (s * 1.24, 0.32, 4.1), 0.22),
         ((s * 0.44, 0.26, 6.3), (s * 0.62, 0.22, 6.0), 0.04)], keel=1.0,
    )  # fmt: skip
    blade(hull, brow, 12, 7, SHELL, 0.6)
    for i in range(4):
        z, x = 4.75 - i * 0.42, 1.10 + i * 0.13
        m = look((s * x, 0.12, z), (s * 0.95, 0.10, 0.45))
        r = 0.105 - i * 0.012
        lathe(hull, [(-0.10, r * 1.5), (0.0, r * 1.5), (0.03, r * 1.1), (-0.02, r * 0.9)], m, 10, SINEW, cap=(False, False), squash=(1.7, 1))
        lathe(hull, [(-0.05, r * 0.95), (0.0, r * 0.7), (0.02, 0.0)], m, 8, LENS, cap=(False, False), squash=(1.7, 1))
# The slit: a tall black gap with a blade of plasma in it
slit = look((0, -0.02, 5.35), (0, -0.02, 1))
lathe(hull, [(-0.6, 0.55), (0.10, 0.50), (0.34, 0.40), (0.30, 0.32), (-0.25, 0.22)], slit, 16,
      codes=[SHELL, SINEW, SINEW, MACHINERY], cap=(False, True), squash=(1.1, 0.72))  # fmt: skip
edge = Blade([((0, 0.28, 4.9), (0, -0.30, 4.9), 0.10), ((0, 0.22, 5.6), (0, -0.26, 5.6), 0.09), ((0, 0.0, 6.45), (0, -0.08, 6.45), 0.02)],
             up=(1, 0, 0), keel=1.0)  # fmt: skip
isle = Geo.new_isle()
rings = [hull.verts(edge.ring(a, 8), 0, e) for a, e in ((0.0, 0.06), (0.35, 0.12), (0.7, 0.4), (0.9, 0.8), (1.0, 1.0))]
for one, two in zip(rings, rings[1:]):
    hull.strip(one, two, STRIP, isle)
hull.face(rings[0], HIDDEN, isle)
hull.face(rings[-1], STRIP, isle)

# Stumps under the wings, flat engines in the wing roots, the whip
for s in (1, -1):
    stump = Blade([((s * 1.1, 0.16, 2.3), (s * 1.0, 0.10, -3.2), 0.95), ((s * 2.15, 0.22, 1.2), (s * 2.0, 0.12, -3.0), 0.62)], keel=1.1)
    core(hull, stump, 14, 3, 0.96)
    m = look((s * 0.80, 0.06, -4.25), (s * 0.06, 0, -1))
    flat = (1.75, 0.62)
    lathe(hull, [(-1.3, 0.30), (-0.5, 0.42), (0.0, 0.42), (0.10, 0.36), (0.04, 0.29), (-0.45, 0.24)], m, 18,
          codes=[SHELL, SHELL, HORN, SINEW, SINEW], cap=(False, False), squash=flat)  # fmt: skip
    lathe(hull, [(-0.5, 0.26), (-0.30, 0.25), (-0.26, 0.14), (-0.28, 0.0)], m, 18, codes=[HIDDEN, ENGINE, ENGINE],
          emit=[0.2, 0.25, 0.7, 1.0], cap=(False, False), squash=flat)  # fmt: skip
    lid = Blade([((s * 0.25, 0.42, -2.9), (s * 1.75, 0.34, -2.7), 0.16), ((s * 0.34, 0.36, -4.1), (s * 1.50, 0.30, -3.9), 0.13),
                 ((s * 0.62, 0.24, -5.0), (s * 1.14, 0.22, -4.9), 0.08), ((s * 0.86, 0.12, -5.75), (s * 0.94, 0.12, -5.72), 0.02)], keel=1.0)  # fmt: skip
    blade(hull, lid, 10, 8, SHELL, 0.45)
tail = Sweep([((0, 0.04, -4.4), 0.34, 0.26), ((0, 0.02, -6.0), 0.17, 0.14), ((0.05, 0.10, -7.6), 0.09, 0.08), ((0.14, 0.32, -9.3), 0.015, 0.015)], keel=1.0)
core(hull, tail, 7, 7, 0.8)
shells(hull, tail, [0.0, 0.16, 0.32, 0.48, 0.64, 0.80, 1.0], count=8, flare=0.16, rng=rng, light=True)

# --- wings ----------------------------------------------------------------------------------

SPAR = Curve([0, 0.25, 0.5, 0.75, 1.0], [(1.55, 0.26, 2.55), (3.45, 0.62, 1.25), (5.45, 0.66, -0.55), (7.35, 0.26, -2.75), (8.95, -0.50, -5.75)])
# Tips of the blades, from the body outwards
TIPS = [(1.95, 0.02, -4.35), (3.35, 0.10, -5.35), (4.75, 0.16, -5.35), (6.15, 0.08, -5.85), (7.75, -0.24, -6.45)]


def wing(s):
    geo = Geo()
    side = vec(s, 1, 1)
    spar = lambda t: SPAR(np.array([t]))[0]  # noqa: E731
    # Five blades fan out under the leading edge; each lies on the next one
    for i in range(4, -1, -1):
        t0, t1 = 0.02 + i * 0.165, 0.34 + i * 0.165 - (0.10 if i == 4 else 0)
        inner, outer, tip = spar(t0), spar(min(t1, 0.97)), vec(*TIPS[i])
        lift = vec(0, 0.055 * (4 - i) - 0.10, 0)
        leaf = Blade(
            [
                ((inner + lift + (0, 0, 0.15)) * side, (outer + lift + (0, 0, 0.15)) * side, 0.20, 0.10),
                ((inner * 0.62 + tip * 0.38 + lift - (0.05, 0, 0)) * side, (outer * 0.62 + tip * 0.38 + lift + (0.16, 0, 0)) * side, 0.17, 0.12),
                ((inner * 0.26 + tip * 0.74 + lift + (0.06, 0, 0)) * side, (outer * 0.26 + tip * 0.74 + lift + (0.12, 0, 0)) * side, 0.12, 0.08),
                ((tip + lift * 0.4 - (0.03, 0, 0)) * side, (tip + lift * 0.4 + (0.03, 0, 0)) * side, 0.02),
            ],
            keel=1.0,
        )  # fmt: skip
        blade(geo, leaf, 12, 8, SHELL, float(np.clip(rng.normal(0.5, 0.2), 0, 1)))
        # A second, narrower plate on top of each blade, and light in the shadow of its edge
        plate(geo, leaf, [(0.06, 0.13), (0.06, 0.37), (0.45, 0.36), (0.80, 0.26), (0.45, 0.14)],
              [(0, -0.04, 0), (0, 0.025, 0.4), (0.03, 0.045, 0.6)], SHELL, da=0.2, db=0.12, tone=float(np.clip(rng.normal(0.5, 0.25), 0, 1)))  # fmt: skip
        seam_light(geo, leaf, [(a, 0.455 - 0.03 * a) for a in np.linspace(0.10, 0.86, 9)], 0.045, 0.9, lift=0.012)
    # Leading edge: long overlapping plates, sharp in front
    def at(t, chord, drop=0.0):
        p, q = spar(t), spar(min(t + 0.01, 1.0) if t < 1 else t)
        d = q - p if t < 1 else p - spar(0.99)
        back = np.cross(d / np.linalg.norm(d), (0, 1, 0))
        back = back if back[2] < 0 else -back
        return p + back * chord - (0, drop, 0)

    breaks = [(0.0, 0.42, 1.25, 1.05), (0.34, 0.76, 1.0, 0.72), (0.68, 1.0, 0.68, 0.05)]
    for k, (t0, t1, c0, c1) in enumerate(breaks):
        ts = np.linspace(t0, t1, 6)
        last = k == 2
        stations = []
        for j, t in enumerate(ts):
            f = j / 5
            chord = c0 + (c1 - c0) * f
            if not last and j == 5:
                chord *= 0.45
            swell = 0.05 * (1 - f)
            stations.append(((at(t, -0.42 * chord) + (0, swell, 0)) * side, (at(t, 0.60 * chord) + (0, swell, 0)) * side,
                             (0.42 - 0.10 * k) * (1 - 0.75 * f if last else 1 - 0.25 * f), 0.05))  # fmt: skip
        if k == 0:  # runs into the head as a long, thin root
            stations = [(vec(0.95, 0.10, 4.75) * side, vec(1.02, 0.10, 4.55) * side, 0.03), (vec(1.42, 0.24, 3.75) * side, vec(1.10, 0.22, 3.05) * side, 0.26),
                        *stations[1:]]  # fmt: skip
        slat = Blade(stations, keel=1.35)
        blade(geo, slat, 14, 14 if k == 0 else 11, SHELL, 0.35 + 0.15 * k)
        seam_light(geo, slat, [(a, 0.47) for a in np.linspace(0.08, 0.90, 10)], 0.05, 1.0, lift=0.02)
    # Machinery between spar and blades: what a hole in the wing shows
    root = Blade([(at(0.0, -0.1) * side, vec(s * 1.5, 0.05, -2.9), 0.42), (at(0.35, 0.1) * side, vec(s * 3.3, 0.18, -2.6), 0.26),
                  (at(0.8, 0.1) * side, vec(s * 6.6, 0.0, -4.4), 0.10)], keel=1.0)  # fmt: skip
    blade(geo, root, 10, 7, MACHINERY)
    return geo


model.part("wing_r").add(wing(1))
model.part("wing_l").add(wing(-1))

model.point("muzzle_slash", (0, -0.02, 6.9), (0, 0, 1))
model.point("exhaust_1", (0.82, 0.06, -4.5), (0.06, 0, -1), 0.34)
model.point("exhaust_2", (-0.82, 0.06, -4.5), (-0.06, 0, -1), 0.34)
model.point("smoke_hull", (0, 1.1, -0.6), (0, 1, 0))
model.point("smoke_wing_r", (2.2, 0.4, -0.8), (0, 1, 0))
model.point("smoke_wing_l", (-2.2, 0.4, -0.8), (0, 1, 0))
model.finish(ao_distance=1.4, spill=1.0)
