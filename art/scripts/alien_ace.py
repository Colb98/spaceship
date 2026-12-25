"""Builds the alien ace: the best pilot of the enemy, an answer to the player's ship.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_ace.py

The only alien that is the same on both sides. A needle body with a dark canopy, two swords that
reach forward from the elbows of inverted gull wings, and a gold halo around the engine: from
above a trident on a crescent, from behind a ring of light over a wide W. Black lacquer with gold
edges. Zones: hull, wing_l, wing_r, engine.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Blade, Sweep, blade, core, maw, rib, seam_light, shells  # noqa: E402
from shipkit import (  # noqa: E402
    FOIL, HORN, LENS, MACHINERY, SHELL, SINEW, Geo, Model, Surface, lathe, look, pipe, plate, unit, vec,
)  # fmt: skip

model = Model("alien_ace")
rng = np.random.default_rng(100)


def shade(spread=0.16):
    return float(np.clip(rng.normal(0.45, spread), 0, 1))


def lancet(geo, surface, a0, a1, b, width, height, da=0.08, gold=0.012, peak=0.42, code=SHELL, lift=0.0, tone=None, db=None):
    """Long pointed plate with a gold rim. `width` is in b, half of the widest place."""
    ts = np.linspace(0, 1, 8)
    wide = width * np.interp(ts, [0, peak * 0.5, peak, 1], [0.0, 0.78, 1.0, 0.0])
    wide[0] = width * 0.10

    def outline(grow, reach):
        r = [(a0 - reach + (a1 - a0 + 2 * reach) * t, b + w + grow * (0 < i)) for i, (t, w) in enumerate(zip(ts, wide))]
        left = [(a0 - reach + (a1 - a0 + 2 * reach) * t, b - w - grow) for t, w in zip(ts[-2::-1], wide[-2::-1])]
        return r[:-1] + [(a1 + reach * 2, b)] + left

    if gold:
        plate(geo, surface, outline(gold, 0.008), [(0, -0.08, 0), (0, lift + height * 0.35, 0.4), (0.012, lift + height * 0.45, 0.6)], FOIL, da=da, db=db, tone=0.5)
    plate(geo, surface, outline(0, 0), [(0, -0.02, 0), (0, lift + height * 0.7, 0.4), (0.03, lift + height, 0.6)], code, da=da, db=db, tone=shade() if tone is None else tone)


# --- body -----------------------------------------------------------------------------------

hull = model.part("hull")
body = Sweep(
    [
        ((0, -0.16, 8.9), 0.04, 0.04),
        ((0, -0.10, 7.2), 0.30, 0.24),
        ((0, 0.02, 5.0), 0.62, 0.50),
        ((0, 0.18, 2.6), 0.98, 0.84),
        ((0, 0.24, 0.2), 1.16, 1.02),
        ((0, 0.16, -2.2), 1.02, 0.90),
        ((0, 0.04, -4.3), 0.74, 0.68),
    ],
    keel=1.3,
)
core(hull, body, 12, 8, 0.86, code=MACHINERY, a0=0.03)
shells(hull, body, [0.0, 0.20, 0.40, 0.60, 0.80, 1.0], count=16, flare=0.035, rng=rng, lip=0.03, tuck=0.12, light=True, end=False)
# Lacquer plates with gold rims: ridge, shoulders, flanks, keel
lancet(hull, body, 0.60, 0.98, 0.25, 0.050, 0.13)
for s in (1, -1):
    lancet(hull, body, 0.10, 0.52, 0.25 + s * 0.082, 0.045, 0.10)
    lancet(hull, body, 0.44, 0.90, 0.25 + s * 0.120, 0.048, 0.10)
    lancet(hull, body, 0.16, 0.60, 0.75 + s * 0.120, 0.060, 0.09)
    lancet(hull, body, 0.52, 0.94, 0.75 + s * 0.120, 0.060, 0.08)
    # Slits of light that look like eyes under the brow, then run back along the flank
    seam_light(hull, body, [(a, 0.25 + s * (0.178 + 0.06 * (a - 0.2))) for a in np.linspace(0.20, 0.40, 9)], 0.085, 1.0, lift=0.05)
    seam_light(hull, body, [(a, 0.25 + s * 0.205) for a in np.linspace(0.45, 0.93, 13)], 0.055, 0.9, lift=0.05)
lancet(hull, body, 0.06, 0.80, 0.75, 0.045, 0.14)

# Canopy: a tear of black glass in a gold frame, as if it had looked at the player's ship
dome = Sweep([((0, 0.42, 4.7), 0.05, 0.05), ((0, 0.62, 3.8), 0.32, 0.30), ((0, 0.80, 2.7), 0.44, 0.46), ((0, 0.98, 1.4), 0.36, 0.38), ((0, 1.12, 0.0), 0.10, 0.12)], keel=1.0)
blade(hull, dome, 16, 12, LENS, 0.5)
for b in (0.02, 0.48):
    path = [dome.points(np.array([a]), np.array([b]))[0] for a in np.linspace(0.02, 0.98, 10)]
    pipe(hull, path, 0.045, 5, FOIL)
for a in (0.42, 0.68):
    pipe(hull, [dome.points(np.array([a]), np.array([b]), 1.02)[0] for b in np.linspace(0.02, 0.48, 9)], 0.030, 5, FOIL)
seam_light(hull, dome, [(a, 0.25) for a in np.linspace(0.12, 0.38, 6)], 0.05, 0.9, lift=0.02)

# Two tall sickle fins on the shoulders of the tail, two short ones under it
for s in (1, -1):
    for root, tip, chord, sweep, thick in ((vec(s * 0.62, 0.72, -1.3), vec(s * 2.35, 3.25, -6.9), 2.5, 1.0, 0.26), (vec(s * 0.55, -0.50, -2.2), vec(s * 1.55, -1.95, -6.2), 1.7, 0.9, 0.20)):
        way = tip - root
        fin = Blade(
            [(root, root - (0, 0, chord), thick), (root + way * (0.36, 0.40, 0.22), root + way * (0.34, 0.40, 0.30) - (0, 0, chord * 0.80), thick * 0.75),
             (root + way * (0.74, 0.74, 0.54), root + way * (0.70, 0.72, 0.62) - (0, 0, chord * 0.52), thick * 0.5), (tip + (0, 0, 0.12), tip, 0.02)],
            up=np.cross(way, (0, 0, 1)), keel=1.2,
        )  # fmt: skip
        blade(hull, fin, 12, 9, SHELL, shade())
        path = [fin.points(np.array([a]), np.array([0.0]))[0] for a in np.linspace(0, 0.99, 9)]
        pipe(hull, path, 0.04, 5, FOIL)
        for b in (0.36, 0.64):
            seam_light(hull, fin, [(a, b) for a in np.linspace(0.14, 0.86, 8)], 0.05, 0.9, lift=0.012)
    # Stumps that stay when a wing is torn off
    stump = Blade([((s * 0.7, 0.20, 1.9), (s * 0.7, 0.10, -3.2), 1.0), ((s * 1.75, -0.12, 1.1), (s * 1.70, -0.16, -2.9), 0.62)], keel=1.1)
    core(hull, stump, 14, 3, 0.9)
    pipe(hull, [(s * 0.8, 0.95, 1.6), (s * 1.18, 0.80, 0.2), (s * 1.15, 0.62, -1.8), (s * 0.75, 0.55, -3.6)], 0.055, 6, SINEW, smooth=1)

# --- wings ----------------------------------------------------------------------------------


def wing(s):
    geo = Geo()
    panel = Blade(
        [
            ((s * 1.35, 0.00, 1.75), (s * 1.35, -0.06, -3.10), 0.66),
            ((s * 2.60, -0.40, 0.95), (s * 2.60, -0.46, -3.00), 0.48),
            ((s * 3.95, -0.62, 0.35), (s * 3.90, -0.68, -3.05), 0.40),
            ((s * 5.45, -0.30, -0.85), (s * 5.35, -0.36, -3.65), 0.28),
            ((s * 6.95, 0.42, -2.85), (s * 6.80, 0.36, -4.85), 0.17),
            ((s * 8.35, 1.42, -6.60), (s * 8.30, 1.40, -6.85), 0.03),
        ],
        keel=1.25,
    )  # fmt: skip
    core(geo, panel, 12, 11, 0.9, code=MACHINERY)
    # Overlapping sails of shell, each with a gold edge towards the tip
    breaks = [(0.0, 0.25), (0.21, 0.44), (0.40, 0.63), (0.59, 0.82), (0.78, 1.0)]
    for i, (a0, a1) in reversed(list(enumerate(breaks))):
        for top in (True, False):
            lo, hi = (0.045, 0.40) if top else (0.60, 0.955)
            mid = (lo + hi) / 2
            tip = 0.35 if i < 4 else 0.0
            span = a1 - a0
            outline = [(a0, lo), (a0 + span * 0.72, lo), (a1, mid - (0.03 if top else -0.03)), (a0 + span * (1 - tip * 0.5), hi - 0.02), (a0, hi)]
            if not top:
                outline = [(a0, hi), (a0 + span * 0.72, hi), (a1, mid + 0.03), (a0 + span * (1 - tip * 0.5), lo + 0.02), (a0, lo)]
            tall = 0.045 + 0.03 * (4 - i) / 4
            if top and i < 4:
                rim = [(min(a + 0.010 * (a > a0 + 0.01), 1.0), b) for a, b in outline]
                plate(geo, panel, rim, [(0, -0.05, 0), (0, tall * 0.7, 0.4), (0.012, tall * 0.8, 0.6)], FOIL, da=0.09, db=0.10)
            plate(geo, panel, outline, [(0, -0.05, 0), (0, tall, 0.4), (0.025, tall + 0.02, 0.6)], SHELL, da=0.09, db=0.10, tone=shade())
    # Gold leading edge, one long line of light over the whole span
    pipe(geo, [panel.points(np.array([a]), np.array([0.0]))[0] for a in np.linspace(0, 0.995, 17)], 0.055, 6, FOIL)
    seam_light(geo, panel, [(a, 0.415 - 0.03 * a) for a in np.linspace(0.04, 0.93, 22)], 0.075, 1.0, lift=0.03)
    # Trailing blades
    for a, long, w in ((0.13, 1.5, 0.50), (0.34, 1.9, 0.46), (0.53, 1.7, 0.36), (0.70, 1.3, 0.26)):
        p = panel.points(np.array([a]), np.array([0.47]))[0]
        leaf = Blade([(p + (-s * w, 0.02, 0.5), p + (s * w, 0.06, 0.5), 0.14), (p + (-s * w * 0.55 + s * 0.12, 0.05, -long * 0.45), p + (s * w * 0.75 + s * 0.12, 0.10, -long * 0.45), 0.10),
                      (p + (s * 0.36, 0.16, -long), p + (s * 0.40, 0.16, -long), 0.02)], keel=1.0)  # fmt: skip
        blade(geo, leaf, 8, 6, SHELL, shade())
    # Sword: guard, blade with a burning fuller, gold edge
    x = s * 3.95
    hilt = Sweep([((x, -0.62, -3.6), 0.10, 0.10), ((x, -0.58, -2.4), 0.30, 0.34), ((x, -0.52, -0.6), 0.36, 0.42), ((x, -0.40, 0.9), 0.30, 0.36)], keel=1.1)
    core(geo, hilt, 10, 5, 0.86)
    shells(geo, hilt, [0.0, 0.34, 0.68, 1.0], count=12, flare=0.08, rng=rng, light=True)
    lathe(geo, [(-0.10, 0.40), (0.0, 0.50), (0.10, 0.50), (0.18, 0.38), (0.14, 0.28)], look((x, -0.39, 1.0), (0, 0.06, 1)), 16, codes=[SHELL, FOIL, FOIL, SINEW], cap=(False, False), squash=(0.9, 1.15))
    edge = Blade([((x, 0.02, 0.9), (x, -0.76, 0.9), 0.26), ((x, 0.02, 2.4), (x, -0.62, 2.4), 0.22), ((x, -0.03, 4.0), (x, -0.42, 4.0), 0.15), ((x, -0.14, 5.7), (x, -0.17, 5.7), 0.02)],
                 up=(s, 0, 0), keel=1.15, front=0.0)  # fmt: skip
    blade(geo, edge, 10, 8, HORN, 0.75)
    for b in (0.25, 0.75):
        seam_light(geo, edge, [(a, b) for a in np.linspace(0.06, 0.90, 9)], 0.10, 1.0, lift=0.012)
    pipe(geo, [edge.points(np.array([a]), np.array([0.0]))[0] for a in np.linspace(0, 0.98, 7)], 0.028, 5, FOIL)
    return geo


model.part("wing_r").add(wing(1))
model.part("wing_l").add(wing(-1))

# --- engine: a jet in a halo -----------------------------------------------------------------

engine = model.part("engine")
tail = Sweep([((0, 0.04, -3.9), 0.70, 0.66), ((0, 0.02, -4.9), 0.80, 0.76), ((0, 0.0, -5.7), 0.66, 0.66)], keel=1.05)
core(engine, tail, 14, 4, 0.9, code=MACHINERY, a1=0.85)
shells(engine, tail, [0.0, 0.52, 1.0], count=16, flare=0.07, rng=rng, light=True, end=False)
maw(engine, (0, 0, -5.8), (0, 0, -1), 0.62, petals=6, sides=16, rng=None, claws=HORN, reach=0.85, light=True, throat=SINEW)


class Halo(Surface):
    """Lens-shaped ring around the engine: a runs around it in degrees, b around the section."""

    eps = (0.05, 1e-3)

    def points(self, a, b):
        t, u = np.radians(a), b * 2 * math.pi
        r = 1.72 + 0.075 * np.sin(u)
        z = -5.95 - 0.42 * np.cos(u) - 0.35 * np.sin(t) ** 2
        return np.stack([np.cos(t) * r, np.sin(t) * r, z], -1)

    def at(self, a, b):
        p, n = super().at(a, b)
        out = unit(p * (1, 1, 0)) * np.sin(np.broadcast_to(b, (len(p),)) * 2 * math.pi)[:, None]
        flip = np.where(np.sum(n * out, -1) < 0, -1, 1)
        return p, n * flip[:, None]


halo = Halo()
isle = Geo.new_isle()
steps, around = 36, 8
rings = [engine.verts(halo.points(np.full(around, 360 * i / steps), np.arange(around) / around)) for i in range(steps)]
for i in range(steps):
    engine.strip(rings[i], rings[(i + 1) % steps], FOIL, isle, 0.6)
seam_light(engine, halo, [(a, 0.75) for a in np.linspace(-88, 268, 41)], 0.16, 1.0, lift=0.012)
for k in range(8):
    a0 = 45 * k + 5
    plate(engine, halo, [(a0, 0.10), (a0 + 30, 0.14), (a0 + 35, 0.25), (a0 + 30, 0.36), (a0, 0.40)], [(0, -0.02, 0), (0, 0.04, 0.4), (0.02, 0.055, 0.6)], SHELL, da=12, db=None, tone=shade())
for i in range(3):  # spokes
    t = math.radians(90 + 120 * i)
    o = vec(math.cos(t), math.sin(t), 0)
    rib(engine, [o * 0.62 + (0, 0, -4.6), o * 1.15 + (0, 0, -4.95), o * 1.62 + (0, 0, -5.7), o * 1.80 + (0, 0, -6.6)], 0.17, 0.12, rng, breaks=3, count=8, up=tuple(o), flare=0.08)
for degrees, long in ((90, 1.0), (45, 0.75), (135, 0.75), (0, 0.9), (180, 0.9), (-45, 0.75), (-135, 0.75), (-90, 1.0)):  # rays
    t = math.radians(degrees)
    o = vec(math.cos(t), math.sin(t), 0)
    side = vec(-math.sin(t), math.cos(t), 0)
    back = -0.35 * math.sin(t) ** 2
    ray = Blade([(o * 1.76 + side * 0.20 + (0, 0, -5.9 + back), o * 1.76 - side * 0.20 + (0, 0, -5.9 + back), 0.10), (o * 1.95 + side * 0.13 + (0, 0, -6.7 + back), o * 1.95 - side * 0.13 + (0, 0, -6.7 + back), 0.07),
                 (o * (1.95 + 0.35 * long) + (0, 0, -6.7 - 1.0 * long + back), o * (1.95 + 0.35 * long) + (0, 0, -6.75 - 1.0 * long + back), 0.02)], up=tuple(o), keel=1.0)  # fmt: skip
    blade(engine, ray, 8, 6, FOIL, 0.6)

for side, s in (("r", 1), ("l", -1)):
    model.point(f"muzzle_{side}", (s * 3.95, -0.15, 5.6), (0, 0, 1))
    model.point(f"smoke_wing_{side}", (s * 1.8, 0.2, -0.8), (0, 1, 0))
model.point("muzzle_nose", (0, -0.16, 8.9), (0, 0, 1))
model.point("exhaust_tail", (0, 0, -6.3), (0, 0, -1), 0.55)
model.point("smoke_engine", (0, 0.7, -4.6), (0, 1, -0.5))
model.point("smoke_hull", (0, 1.2, -0.8), (0, 1, 0))
model.finish(ao_distance=1.4, spill=1.0)
