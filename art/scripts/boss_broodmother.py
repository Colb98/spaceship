"""Builds the Broodmother, the boss of chapter 1: a living mother ship of 420 m.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_broodmother.py

A whale-sized thing in scaled armour with a jawed head, four hatcheries on her flanks and three
weapons that grow out of her skin. From behind, a tunnel 90 by 56 m leads between ribs to her
heart. Zones sit where src/gameplay/enemies/Broodmother.ts has their volumes. `door` closes the
tunnel; code removes it in the last phase.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import finekit  # noqa: E402
from alienkit import Sweep, Vessel, core, eye, maw, pores, rib, sac, scales, seam_light, shells, spike  # noqa: E402
from shipkit import (  # noqa: E402
    HEART, HIDDEN, HORN, MACHINERY, SHELL, SINEW, STRIP, Geo, Model, Plane, lathe, look, matrix, pipe, plate, unit, vec,
)  # fmt: skip

model = Model("boss_broodmother", fine=0.2)
hull = model.part("hull")
rng = np.random.default_rng(77)

# Head, thorax with the front hatcheries, waist, abdomen with the rear ones, stern
BODY = Vessel(
    [
        (-194, 66, 45, 0), (-176, 82, 52, 0), (-140, 102, 60, 1), (-85, 115, 65, 2), (-32, 105, 59, 1), (5, 99, 55, 0), (45, 104, 58, 0),
        (95, 113, 62, 0), (128, 97, 55, -2), (150, 76, 46, -5), (172, 66, 42, -8), (190, 50, 33, -9), (204, 30, 21, -9),
    ],
    square=2.8,
)  # fmt: skip
TUNNEL = Vessel([(-194, 53, 36, 0), (-180, 51, 34, 0), (20, 51, 34, 0), (52, 46, 30, 0), (66, 30, 19, 0)], square=5.5, inside=True)
CLEAR = Vessel([(-200, 47.6, 30.6, 0), (70, 47.6, 30.6, 0)], square=6.0)  # path of the ribs, just outside the free way
BAYS = [(-1, 95), (1, 95), (-1, -85), (1, -85)]


def count(label, geo, before=[0]):  # noqa: B006
    now = geo.triangles()
    print(f"    {label:<18}{now - before[0]:>7}")
    before[0] = now


def cyst(geo, centre, outward, radius, claws=5):
    """Withered pod under folded claws. It has no light: only what can be shot may look like an egg."""
    m = look(centre, outward, (0, 1, 0) if abs(unit(outward)[1]) < 0.9 else (0, 0, 1))
    r = radius * 0.86
    lathe(geo, [(-0.7 * r, 1.2 * r), (-0.15 * r, 1.14 * r), (0.2 * r, 0.9 * r), (0.4 * r, 0.52 * r), (0.46 * r, 0.2 * r), (0.36 * r, 0)], m, 11,
          codes=[SHELL, SHELL, SHELL, SINEW, SINEW], cap=(False, False), tone=0.35)  # fmt: skip
    for i in range(claws):
        t = 2 * math.pi * (i + rng.uniform(-0.15, 0.15)) / claws
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        c, along = m[:3, 3], m[:3, 2]
        spike(geo, c + out * r * 1.16 - along * r * 0.2, c + out * r * 0.12 + along * r * 0.62, r * 0.2, code=HORN,
              bend=out * r * 0.2 + along * r * 0.24, sides=4)  # fmt: skip


# --- body with the tunnel in it -------------------------------------------------------------


def shell_with_tunnel():
    """One closed solid: over the back to the stern, round the rim and down the throat."""
    isle = Geo.new_isle()
    n = 40
    rings = [hull.verts(BODY.ring(z, n, 0.965)) for z in np.linspace(184, -192, 15)]
    rings.append(hull.verts(TUNNEL.ring(-193, n, 1.06)))
    split = len(rings)
    rings += [hull.verts(TUNNEL.ring(z, n)) for z in np.linspace(-188, 64, 14)]
    for i in range(len(rings) - 1):
        hull.strip(rings[i], rings[i + 1], SINEW, isle, 0.35)
    hull.face(rings[0], SINEW, isle)
    hull.face(rings[-1], SINEW, isle)
    del split


shell_with_tunnel()


def bare(_row, z, b):
    """No armour where a hatchery or a weapon sits, nor along the light seams."""
    side = abs(((b + 0.25) % 0.5) - 0.25)
    if any(abs(z - bay) < 27 for _, bay in BAYS) and side < 0.085:
        return True
    if abs(b - 0.25) < 0.05 and (abs(z - 90) < 16 or abs(z + 70) < 17):
        return True
    return abs(b - 0.75) < 0.05 and abs(z - 20) < 17


rows = list(np.concatenate([np.linspace(198, 120, 5), np.linspace(98, -188, 14)]))
scales(hull, BODY, rows, lambda i: 14 if i == 0 else 18 if i < 3 else 24, rng, thick=1.5, rise=3.6, skip=bare, point=0.5)
count("body", hull)

# --- weather side: seams, ribs, crest, pods -------------------------------------------------


def side(s):
    def angle(b):
        return b if s > 0 else 0.5 - b

    # Ribs that grip the back, in the gaps between the hatcheries
    for z, reach in ((148, 0.8), (52, 1.0), (28, 1.05), (4, 1.05), (-22, 1.0), (-44, 0.95), (-128, 0.95), (-150, 0.85)):
        bend = [(0.215, 1.02), (0.13, 1.09), (0.03, 1.13), (-0.07, 1.12), (-0.16, 1.03)]
        path = [BODY.points(z - k * 3.5 + rng.uniform(-1.5, 1.5), angle(b), scale)[0] for k, (b, scale) in enumerate(bend)]
        rib(hull, path, 4.0 * reach, 5.6 * reach, rng, breaks=4, count=7, up=(0, 0.2, 1), flare=0.12)
        pores(hull, BODY, [(z - 9 - k * 0.6, angle(b)) for k, b in enumerate(np.linspace(0.19, -0.13, 26))], rng, 1.3, lift=4.4, lit=0.62)
    # Seams of light from the head to the stern
    for b0, zs, w in ((0.112, np.linspace(172, -170, 34), 2.6), (-0.105, np.linspace(160, -165, 32), 2.2), (0.168, np.linspace(130, -120, 26), 1.4)):
        seam_light(hull, BODY, [(z, angle(b0 + 0.008 * math.sin(z * 0.09) + 0.003 * math.sin(z * 0.31))) for z in zs], w, 0.85, lift=4.2)
    # Spires beside the spine
    for i, z in enumerate((128, 58, 24, -12, -40, -108, -136, -160)):
        h = (30, 24, 31, 40, 34, 42, 33, 22)[i]
        foot = BODY.points(z, angle(0.205), 0.98)[0]
        rib(hull, [foot, foot + (s * 5, h * 0.5, -3), foot + (s * 4, h * 0.88, -13), foot + (-s * 4, h * 1.05, -30)], 3.0, 7.0, rng, breaks=4,
            count=7, up=(0, 0, 1), code=SHELL if i % 3 else HORN, glow=i % 3 == 1)  # fmt: skip
    # Withered pods along the belly
    for z in (128, 66, 44, -30, -54, -80, -130):
        b = -0.205 + rng.uniform(-0.012, 0.012)
        p, n = (r[0] for r in BODY.at(z + rng.uniform(-3, 3), angle(b)))
        cyst(hull, p + n * 2.5, n, float(rng.uniform(6.5, 10.5)))
    # Small lights on the plates: they tell how large she is
    pores(hull, BODY, [(z, angle(b)) for z in np.arange(185, -185, -5.2) for b in (0.045, 0.142, -0.05, -0.15)], rng, 1.0, lift=4.6, lit=0.5,
          emit=(0.15, 0.6))  # fmt: skip
    # Tendons
    for b, r in ((0.09, 1.1), (-0.085, 0.9)):
        pipe(hull, [BODY.points(z, angle(b + 0.004 * math.sin(z * 0.2)), 1.045)[0] for z in np.linspace(140, -165, 16)], r, 5, SINEW)


for s in (1, -1):
    side(s)
count("sides", hull)

for i, z in enumerate((150, 134, 118, 60, 40, 20, 0, -20, -40, -100, -118, -136, -154, -172)):
    y = BODY.points(z, 0.25)[0][1]
    spike(hull, (0, y - 1, z + 3), (rng.uniform(-2, 2), y + rng.uniform(16, 30), z - rng.uniform(12, 24)), 4.6, bend=(0, 4, 3), sides=6)
for i in range(44):
    z, b = rng.uniform(-180, 185), rng.uniform(0, 1)
    if bare(0, z, b):
        continue
    p, n = (r[0] for r in BODY.at(z, b))
    spike(hull, p + n * 1.5, p + n * rng.uniform(7, 15) + (0, 0, -rng.uniform(3, 12)), rng.uniform(0.7, 1.5), code=HORN, sides=4)
count("crest", hull)

# --- what only a close look finds: keel shields, gills, barnacles, tendons, whiskers ---------


def at_side(s, b):
    return b if s > 0 else 0.5 - b


extra = np.random.default_rng(2026)
for i, z in enumerate((168, 146, 126, 68, 48, 28, 8, -12, -32, -48, -94, -112, -130, -148, -166)):  # shields along the spine
    wide = 0.034 + 0.010 * math.sin(i * 1.9)
    finekit.shield(hull, BODY, z + 13, z - 15, 0.25 - wide, 0.25 + wide, 14, 0.25 + extra.uniform(-0.006, 0.006), 3.4, 6.5 + extra.uniform(-1, 2),
                   SHELL, float(extra.uniform(0.3, 0.8)), nu=10, nv=9)  # fmt: skip
for s in (1, -1):
    for z in (40, 16, -9, -33, -139):  # gills between the ribs, dim inside
        for k in range(3):
            b = 0.055 - 0.05 * k
            finekit.vein(hull, BODY, [(z - 1.5 * abs(t), at_side(s, b + 0.017 * t)) for t in np.linspace(-1, 1, 6)], 2.4, 0.32, lift=3.9, deep=4.5)
    for k in range(5):  # tendons from the cheeks to the pincers
        a, c = BODY.points(150 - k * 9, at_side(s, 0.075 - k * 0.042), 1.0)[0], vec(s * (92 + 3 * k), -6 - 3.2 * k, 146 - 2 * k)
        pipe(hull, [a, a * 0.55 + c * 0.45 + vec(s * 7, 2.5, 2), c], 1.7 - 0.15 * k, 8, SINEW, smooth=2)
    for k in range(6):  # whiskers around the mouth
        t = -0.9 + 0.36 * k
        root = vec(s * math.cos(t) * 35, -10 + math.sin(t) * 34, 203)
        out = unit(vec(s * math.cos(t), math.sin(t), 0))
        long = extra.uniform(24, 44)
        path = [root, root + out * 9 + (0, 0, long * 0.3), root + out * (12 + 3 * math.sin(k * 2.3)) + (0, -2, long * 0.62), root + out * (6 + 6 * math.sin(k * 1.7)) + (0, -5, long)]
        rib(hull, path, 1.25, 1.25, extra, breaks=3, count=8, up=out, code=SINEW, tip=1.2)
    for _ in range(9):  # colonies of barnacles
        z0, b0 = extra.uniform(-170, 165), extra.choice((0.185, 0.075, -0.03, -0.15)) + extra.uniform(-0.02, 0.02)
        if bare(0, z0, at_side(s, b0)) or bare(0, z0 + 9, at_side(s, b0)) or bare(0, z0 - 9, at_side(s, b0)):
            continue
        for _ in range(int(extra.integers(5, 11))):
            z, b = z0 + extra.normal(0, 5), b0 + extra.normal(0, 0.010)
            p, n = (r[0] for r in BODY.at(z, at_side(s, b)))
            r = float(extra.uniform(0.9, 2.4))
            lathe(hull, [(-3, r * 1.5), (3.2, r * 1.25), (3.2 + r * 1.1, r * 0.72), (3.1 + r * 1.05, r * 0.45), (3.2, r * 0.3), (3.0, 0)],
                  look(p, unit(n + extra.normal(0, 0.18, 3))), 9, codes=[HORN, HORN, HORN, SINEW, SINEW], cap=(False, False), tone=float(extra.uniform(0.2, 0.8)))  # fmt: skip
for k in range(12):  # tendrils that trail from the stern, outside the way in
    b = (k + 0.5) / 12
    p = BODY.points(-190, b, 0.99)[0]
    out, long = unit(p * (1, 1, 0)), extra.uniform(20, 42)
    path = [p, p + out * 3 + (0, 0, -long * 0.35), p + out * (5 + 3 * math.sin(k * 2.7)) + (0, 0, -long * 0.7), p + out * (2 + 5 * math.sin(k * 1.3)) + (0, 0, -long)]
    rib(hull, path, 1.9, 1.7, extra, breaks=3, count=8, up=out, code=SINEW if k % 3 else HORN, tip=1.0)
count("close detail", hull)

# --- head -----------------------------------------------------------------------------------

mouth = look((0, -10, 198), (0, -0.05, 1))
lathe(hull, [(-18, 30), (3, 36), (10, 32), (9, 26), (-4, 21), (-16, 17)], mouth, 26, codes=[SHELL, SHELL, SINEW, SINEW, SINEW], cap=(False, False))
lathe(hull, [(-30, 19), (-12, 17.8), (-8, 10), (-9, 0)], mouth, 22, codes=[HIDDEN, SINEW, SINEW], cap=(False, False))
for ring, (radius, depth, teeth, size) in enumerate(((29, 8, 15, 13), (21.5, -3, 11, 9))):
    for k in range(teeth):
        t = 2 * math.pi * (k + 0.5 * ring) / teeth
        out = mouth[:3, 0] * math.cos(t) + mouth[:3, 1] * math.sin(t)
        root = (mouth @ np.array([0, 0, depth, 1]))[:3] + out * radius
        spike(hull, root, root - out * size + mouth[:3, 2] * size * 0.75, size * 0.2, code=HORN, bend=mouth[:3, 2] * size * 0.2, sides=5)
for s in (1, -1):
    tip = (214, 208)[s < 0]
    # Pincers in front of the mouth, tusks over it
    pincer = Sweep(
        [((s * 80, -10, 128), 15, 13), ((s * 112, -17, 155), 15, 11), ((s * 108, -22, 186), 12, 8.5), ((s * 78, -23, 206), 7.5, 5.5), ((s * 38, -21, tip), 0.8, 0.6)],
        keel=1.25,
    )  # fmt: skip
    core(hull, pincer, 10, 9, 0.85)
    shells(hull, pincer, [0.0, 0.15, 0.31, 0.47, 0.64, 1.0], count=12, flare=0.13, rng=rng, glow=True)
    for a in (0.55, 0.66, 0.77):
        p = pincer.centre(a)[0]
        spike(hull, p, p + (-s * 15, 1, -3), 3.0, code=HORN, sides=6)
    rib(hull, [(s * 26, 24, 176), (s * 42, 36, 192), (s * 38, 34, 208), (s * 18, 18, 217)], 5.5, 4.6, rng, breaks=5, count=8, up=(0, 1, 0))
    rib(hull, [(s * 30, -34, 166), (s * 36, -46, 182), (s * 30, -48, 200), (s * 12, -38, 212)], 4.6, 4.0, rng, breaks=5, count=8, up=(0, 1, 0))
    # A frill of horns behind the head, and brows over the eyes
    for k in range(5):
        b = (0.225, 0.16, 0.09, 0.02, -0.06)[k]
        p, n = (q[0] for q in BODY.at(148 - k * 1.5, b if s > 0 else 0.5 - b))
        h = (30, 36, 34, 26, 18)[k]
        rib(hull, [p - n * 3, p + n * h * 0.45 + (0, 0, -4), p + n * h * 0.85 + (0, 0, -14), p + n * h * 1.05 + (0, 0, -30)], 6.0, 3.2, rng, breaks=4, count=7,
            up=(0, 0, 1), code=SHELL if k % 2 else HORN, glow=k % 2 == 1)  # fmt: skip
    # Eyes, more on one side than on the other
    for b, z, r in ((0.115, 183, 6.5), (0.055, 180, 4.6), (0.165, 178, 4.2), (0.005, 176, 3.4), (0.12, 168, 3.0))[: 5 if s > 0 else 3]:
        p, n = (q[0] for q in BODY.at(z, b if s > 0 else 0.5 - b))
        look_at = unit(n * 0.7 + vec(0, 0, 0.8))
        eye(hull, p + n * 2.4, look_at, r, sides=11)
        rib(hull, [p + n * 1 - vec(0, 0, r * 2.4) + (0, r * 0.8, 0), p + n * r * 1.1 + (0, r * 1.25, -r * 0.4), p + n * r * 1.3 + (0, r * 1.2, r * 1.1)], r * 0.75, r * 0.28,
            rng, breaks=2, count=6, up=(0, 1, 0), code=SHELL)  # fmt: skip
count("head", hull)

# --- legs folded under the body, their tips forward -----------------------------------------

for s in (1, -1):
    for z, k in ((40, 1.0), (-10, 1.1), (-60, 0.95)):
        k *= 1 + 0.06 * s
        leg = Sweep(
            [
                ((s * 84, -40, z), 9.5, 8.5), ((s * 122 * k, -47, z + 6), 8.5, 7.0), ((s * 137 * k, -62, z + 26), 6.5, 5.5),
                ((s * 118 * k, -76, z + 56), 4.6, 3.6), ((s * 88 * k, -80, z + 78), 0.6, 0.5),
            ],
            keel=1.2,
        )  # fmt: skip
        core(hull, leg, 7, 6, 0.84)
        shells(hull, leg, [0.0, 0.17, 0.34, 0.51, 0.70, 1.0], count=9, flare=0.15, rng=rng, glow=True)
        for a in (0.42, 0.56):
            p = leg.centre(a)[0]
            spike(hull, p, p + (s * 12, -5, -8), 2.2, code=HORN, sides=5)
        for a, r in ((0.17, 9.4), (0.34, 8.2), (0.51, 6.6)):  # caps over the joints
            finekit.shield(hull, leg, a - 0.055, a + 0.075, 0.10, 0.42, 0.05, 0.26, r * 0.13, r * 0.22, SHELL, 0.75)
        for a in np.linspace(0.2, 0.92, 13):  # bristles along the shin
            p, n = (q[0] for q in leg.at(a, 0.62 + 0.07 * math.sin(a * 40)))
            spike(hull, p - n * 0.4, p + n * (2.2 + 2.6 * (1 - a)) + (0, 0, 2.5), 0.55, code=HORN, sides=4)
count("legs", hull)

# --- engines at the corners of the stern ----------------------------------------------------

for s in (1, -1):
    for v in (1, -1):
        x, y = s * 80, v * 33
        pod = Sweep([((x * 0.92, y * 0.8, -118), 8, 8), ((x, y, -140), 17, 15), ((x, y, -166), 16, 14.5), ((x, y, -180), 13.5, 12.5)], keel=1.02)
        core(hull, pod, 14, 5, 0.9, a1=0.86)
        shells(hull, pod, [0.05, 0.35, 0.68, 1.0], count=13, flare=0.10, rng=rng, glow=True, end=False)
        maw(hull, (x, y, -181), (0, 0, -1), 12.5, petals=6, sides=18, rng=rng, plain=True, throat=SINEW)
        name = f"{'u' if v > 0 else 'd'}{'r' if s > 0 else 'l'}"
        model.point(f"exhaust_{name}", (x, y, -190), (0, 0, -1), 9.5)
count("engines", hull)

# --- rim and tunnel -------------------------------------------------------------------------

for k in range(18):  # fangs around the entrance, bent outwards so that the way in stays free
    b = (k + 0.5) / 18
    p = TUNNEL.points(-188, b, 1.12)[0]
    out = unit(p * (1, 1, 0))
    rib(hull, [p + (0, 0, 8), p + out * 5 + (0, 0, -6), p + out * 7 + (0, 0, -17), p + out * 3 + (0, 0, -27 + 5 * math.sin(k * 2.1))], 3.4, 2.2, rng,
        breaks=2, count=6, up=out)  # fmt: skip
seam_light(hull, TUNNEL, [(-189.5, b) for b in np.linspace(0.0, 0.5, 26)], 1.6, 1.0, lift=0.2)
seam_light(hull, TUNNEL, [(-189.5, b) for b in np.linspace(0.5, 1.0, 26)], 1.6, 1.0, lift=0.2)

ARCHES = np.linspace(-172, 38, 11)
for i, z in enumerate(ARCHES):
    for half in (0, 1):
        # From the floor up one side to the roof; the two halves overlap there like fingers
        bs = np.array([-0.27, -0.2, -0.145, -0.105, -0.05, 0.05, 0.105, 0.145, 0.2, 0.27])  # closer in the corners
        bs = bs if half == 0 else 0.5 - bs
        path = [CLEAR.points(z + 1.5 * math.sin(b * 9 + i), b)[0] for b in bs]
        rib(hull, path, 2.4, 2.9, rng, breaks=5, count=6, up=(0, 0, 1), flare=0.12, tip=1.6)
        near = z - 5.5
        span = np.linspace(-0.245, 0.245, 20) if half == 0 else np.linspace(0.255, 0.745, 20)
        seam_light(hull, TUNNEL, [(near, b) for b in span], 1.2, 0.8, lift=0.4)
count("rim and arches", hull)

# Armour only in the corners; between them raw flesh at the sides, machinery in floor and roof
scales(hull, TUNNEL, list(np.linspace(-190, 48, 13)), 20, rng, thick=0.6, rise=1.0, point=0.35,
       skip=lambda _r, _z, b: abs(((b + 0.125) % 0.25) - 0.125) < 0.045)  # fmt: skip
for b, w in ((0.125, 1.5), (0.375, 1.5), (0.625, 1.2), (0.875, 1.2)):  # lines that lead to the heart
    seam_light(hull, TUNNEL, [(z, b + 0.004 * math.sin(z * 0.12)) for z in np.linspace(-184, 44, 30)], w, 0.75, lift=3.7)
bays = np.linspace(-183, 27, 11)
for z in bays:
    for v in (1, -1):  # floor and roof: metal ducts and hatches between the arches
        y = v * TUNNEL.points(z + 11, 0.25)[0][1]
        face = Plane(matrix(vec(0, y, z + 10.5), vec(1, 0, 0), vec(0, -v, 0), vec(0, 0, 1)))
        for x, w in ((-9.5, 6.5), (0, 9.5), (9.5, 6.5)):
            half, long = w / 2, float(rng.uniform(5.5, 8.0))
            plate(hull, face, [(-long, x - half), (long, x - half), (long, x + half), (-long, x + half)], [(0, -1, 0), (0, 1.1, 0.5), (0.35, 1.4, 0.6)], MACHINERY,
                  tone=float(rng.random()))  # fmt: skip
    for s in (1, -1):  # muscles along the walls
        for k in range(2):
            y = (k - 0.5) * 13 + rng.uniform(-1.5, 1.5)
            x = s * 50.5
            rib(hull, [(x, y, z), (x - s * 1.8, y + 1, z + 7), (x - s * 1.6, y - 0.5, z + 14), (x + s * 0.5, y, z + 21)], 4.6, 1.8, rng, breaks=2, count=5,
                up=(s, 0, 0), code=SINEW, tip=0.8)  # fmt: skip
for b, k, r in ((0.045, 0, 1.0), (0.455, 1, 0.9), (0.545, 2, 0.8), (0.955, 3, 1.0), (0.19, 4, 0.7), (0.31, 5, 0.7), (0.69, 6, 0.8), (0.81, 7, 0.7)):
    pipe(hull, [TUNNEL.points(z, b + 0.006 * math.sin(z * 0.11 + k * 2), 0.955)[0] for z in np.linspace(-187, 50, 12)], r, 5, (SINEW, MACHINERY)[k % 2])
pores(hull, TUNNEL, [(z, b) for z in np.arange(-180, 45, 6) for b in (0.06, 0.19, 0.31, 0.44, 0.56, 0.69, 0.81, 0.94)], rng, 0.8, lift=2.2, lit=0.4)
count("tunnel lining", hull)

# Behind the heart: a wall of flesh, and tendons that hold her from all sides
for k in range(16):
    t = 2 * math.pi * k / 16 + rng.uniform(-0.1, 0.1)
    z = 30 + rng.uniform(4, 26)
    wall = TUNNEL.points(z, (t / (2 * math.pi)) % 1, 1.0)[0]
    grip = vec(math.cos(t) * 14, math.sin(t) * 12, 30 + (z - 30) * 0.3)
    middle = (wall + grip) / 2 + vec(0, 1.5 * math.sin(k), 3)
    pipe(hull, [wall, wall * 0.7 + middle * 0.3, middle, grip], float(rng.uniform(1.0, 2.2)), 7, SINEW, smooth=1)
for k in range(9):
    t = 2 * math.pi * (k + 0.5) / 9
    cyst(hull, (math.cos(t) * 26, math.sin(t) * 16.5, 55), (-math.cos(t) * 0.5, -math.sin(t) * 0.5, -1), 5.2, claws=4)
count("nest", hull)

# --- sockets of the hatcheries --------------------------------------------------------------

for s, z in BAYS:
    m = look((s * 103, 0, z), (s, 0, 0))
    lathe(hull, [(-8, 27), (2, 32), (8, 33), (12, 29), (11, 24), (2, 20), (-4, 0)], m, 28, codes=[SHELL, SHELL, SHELL, SINEW, SINEW, SINEW])
    for k in range(8):
        t = 2 * math.pi * (k + 0.5) / 8
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        c, along = m[:3, 3], m[:3, 2]
        rib(hull, [c + out * 38 - along * 4, c + out * 38 + along * 8, c + out * 34 + along * 17, c + out * 27 + along * 22], 3.6, 2.8, rng, breaks=2,
            count=6, up=out)  # fmt: skip
    for k in range(14):  # muscles that hold the socket in the flank
        t = 2 * math.pi * (k + 0.3 * math.sin(k * 2.1)) / 14
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        c, along = m[:3, 3], m[:3, 2]
        far = BODY.at(z + 45 * out[2], at_side(s, 0.135 * out[1]))[0][0]
        pipe(hull, [c + out * 31 + along * 5, c + out * 37 + along * 5.5, far * 0.5 + (c + out * 41) * 0.5 + along * 2.5, far], 1.5 + 0.5 * math.sin(k * 1.7), 8, SINEW, smooth=2)
count("sockets", hull)

# --- zones ----------------------------------------------------------------------------------

for i, (s, z) in enumerate(BAYS):
    name = f"bay_{i + 1}"
    geo = model.part(name)
    c = vec(s * 124, 0, z)
    m = look(c, (s, 0, 0))
    # The ring of light in the socket goes out together with the hatchery
    lathe(geo, [(11.2, 27.6), (12.2, 27.2), (12.2, 26.2), (11.2, 25.8)], look((s * 103, 0, z), (s, 0, 0)), 28, STRIP, emit=[0.5, 1, 1, 0.5],
          cap=(False, False))  # fmt: skip
    # The great sac, with smaller eggs crowding around it
    lathe(geo, [(17.5 * 1.12 * math.sin(x), 17.5 * math.cos(x)) for x in np.linspace(-0.95, math.pi / 2, 9)], m, 24, HEART, emit=[1] * 9,
          cap=(False, False))  # fmt: skip
    lathe(geo, [(-20, 16), (-12, 22), (-5, 23.5), (-1, 21.5), (-2.5, 17.4)], m, 26, codes=[SINEW, SHELL, SINEW, SINEW], cap=(False, False))
    finekit.net(geo, m, 17.5, 1.12, cords=9, thick=0.045)
    for k in range(6):
        t = 2 * math.pi * k / 6 + 0.3 * i
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        sac(geo, c + out * 20.5 + m[:3, 2] * -2.0, out * 0.75 + m[:3, 2], float(rng.uniform(3.8, 5.6)), rng, claws=3, sides=10, emit=0.85)
    for k in range(7):  # claws that open when the drones leave
        t = 2 * math.pi * (k + 0.5) / 7 + 0.3 * i
        out = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t)
        along = m[:3, 2]
        rib(geo, [c + out * 22 - along * 8, c + out * 24.5 + along * 5, c + out * 18 + along * 18, c + out * 6 + along * 25.5], 2.6, 1.9, rng,
            breaks=4, count=7, up=out, code=SHELL if k % 2 else HORN, glow=k % 2 == 1)  # fmt: skip
    model.point(f"bay_exit_{i + 1}", c + m[:3, 2] * 30, (s, 0, 0))
    model.point(f"smoke_{name}", c + m[:3, 2] * 12 + (0, 14, 0), (s, 0.5, 0))

# Laser: a stalk that carries one huge eye inside an open crown
laser = model.part("laser")
base = vec(0, 58, 90)
stalk = Sweep([(base, 13, 13), (base + (0, 9, 1), 9.5, 9.5), (base + (0, 16, 2), 8.0, 8.0), (base + (0, 21, 1), 9.5, 9.5)], up=(0, 0, 1), keel=1.0)
core(laser, stalk, 12, 4, 0.9)
shells(laser, stalk, [0.0, 0.34, 0.68, 1.0], count=14, flare=0.13, rng=rng, glow=True, end=False)
up = look((0, 79.5, 90.5), (0, 1, 0.12), (0, 0, 1))
lathe(laser, [(-3, 9.0), (1.5, 9.4), (2.5, 8.4), (1.5, 7.6)], up, 20, codes=[SHELL, SINEW, SINEW], cap=(False, False))
lathe(laser, [(7.4 * math.sin(x), 7.4 * math.cos(x)) for x in np.linspace(-0.4, math.pi / 2, 7)], up, 20, HEART, emit=[1] * 7, cap=(False, False))
for k in range(6):
    t = 2 * math.pi * k / 6
    c, d = math.cos(t), math.sin(t)
    rib(laser, [(c * 9, 72, 90 + d * 9), (c * 14.5, 78, 90 + d * 14.5), (c * 14, 86, 90 + d * 14), (c * 9.5, 92.5, 90 + d * 9.5)], 2.0, 1.4, rng, breaks=4,
        count=8, up=(c, 0.2, d), glow=True)  # fmt: skip
    spike(laser, (c * 11, 60, 90 + d * 11), (c * 17, 68, 90 + d * 17), 1.8, code=HORN, sides=5)
model.point("muzzle_laser", (0, 84, 90), (0, 1, 0))
model.pivot("laser", base)

# Launcher: a barnacle full of tubes
launcher = model.part("launcher")
seat = look((0, 57, -70), (0, 1, 0), (0, 0, 1))
dome = [(18 * math.sin(x) * 0.95, 18.5 * math.cos(x)) for x in np.linspace(0, math.pi / 2 - 0.02, 7)]
lathe(launcher, [(-5, 20), *dome], seat, 24, SINEW, cap=(False, False))
spots = [(0.0, 0.0)] + [(0.50, k * 60) for k in range(6)] + [(0.98, k * 30 + 15) for k in range(12)]
for tilt, turn in spots:
    t = math.radians(turn)
    d = vec(math.sin(tilt) * math.cos(t), math.cos(tilt), math.sin(tilt) * math.sin(t))
    p = vec(0, 57, -70) + d * (18.4, 17.0, 18.4)
    tube = look(p - d * 2, d, (0, 0, 1))
    r = 2.7
    lathe(launcher, [(0, r * 1.35), (3.2, r * 1.3), (4.4, r * 1.05), (4.3, r * 0.82), (-0.5, r * 0.7)], tube, 7, codes=[SHELL, HORN, HORN, SINEW],
          cap=(False, False), tone=float(rng.uniform(0.3, 0.9)))  # fmt: skip
    lathe(launcher, [(-3, r * 0.72), (0.3, r * 0.72), (1.5, 0)], tube, 7, codes=[HIDDEN, STRIP], emit=[0.5, 0.5, 1], cap=(False, False))
for k in range(7):
    t = 2 * math.pi * k / 7
    c, d = math.cos(t), math.sin(t)
    rib(launcher, [(c * 21, 54, -70 + d * 21), (c * 24, 61, -70 + d * 24), (c * 22, 69, -70 + d * 22), (c * 17.5, 74, -70 + d * 17.5)], 2.6, 1.8, rng, breaks=3,
        count=7, up=(c, 0.2, d), code=SHELL)  # fmt: skip
model.point("muzzle_launcher", (0, 78, -70), (0, 1, 0))
model.pivot("launcher", (0, 57, -70))

# Emitter: hanging rings around a core that crackles
emitter = model.part("emitter")
down = look((0, -57, 20), (0, -1, 0), (0, 0, 1))
lathe(emitter, [(-4, 19), (3, 17), (6, 11), (9, 7), (20, 4.5), (24, 0)], down, 22, codes=[SHELL, SHELL, SINEW, SINEW, HORN], cap=(False, False))
for z, r in ((8.5, 14.5), (14.5, 11.0), (20, 7.5)):
    lathe(emitter, [(z - 1.0, r), (z, r + 1.3), (z + 1.0, r), (z, r - 1.3), (z - 1.0, r)], down, 24, codes=[HORN, STRIP, STRIP, HORN],
          emit=[0.3, 1, 0.8, 1, 0.3], cap=(False, False))  # fmt: skip
    for k in range(4):
        t = 2 * math.pi * k / 4 + z
        a = (down @ np.array([math.cos(t) * r, math.sin(t) * r, z, 1]))[:3]
        b = (down @ np.array([math.cos(t) * 5.5, math.sin(t) * 5.5, z - 3, 1]))[:3]
        pipe(emitter, [a, b], 0.6, 5, SINEW)
for k in range(7):
    t = 2 * math.pi * k / 7
    c, d = math.cos(t), math.sin(t)
    rib(emitter, [(c * 17, -56, 20 + d * 17), (c * 21, -64, 20 + d * 21), (c * 19, -74, 20 + d * 19), (c * 12, -84, 20 + d * 12)], 2.2, 1.6, rng, breaks=4, count=7,
        up=(c, 0.2, d))  # fmt: skip
model.point("muzzle_emitter", (0, -82, 20), (0, -1, 0))
model.pivot("emitter", (0, -57, 20))

# The heart
heart = model.part("core")
middle = vec(0, 0, 30)
beat = look(middle, (0, 0, -1))
lathe(heart, [(-16.5 * math.cos(t), 15.5 * math.sin(t)) for t in np.linspace(0.02, math.pi - 0.02, 14)], beat, 30, HEART, emit=[1] * 14, cap=(False, False))
for k in range(10):
    t = 2 * math.pi * k / 10
    path = []
    for j, q in enumerate(np.linspace(2.9, 0.75 + 0.2 * math.sin(k * 1.9), 7)):
        w = t + 0.18 * math.sin(j * 1.7 + k)
        path.append(middle + vec(math.cos(w) * math.sin(q) * 16.2, math.sin(w) * math.sin(q) * 16.2, -math.cos(q) * 17.2))
    rib(heart, path, 1.0, 0.9, rng, breaks=4, count=6, up=(math.cos(t), math.sin(t), 0.01), flare=0.2, code=SINEW if k % 3 else HORN)
for k in range(6):
    t = 2 * math.pi * (k + 0.5) / 6
    p = middle + vec(math.cos(t) * 15.2, math.sin(t) * 15.2, -4)
    lathe(heart, [(-2, 3.4), (2.0, 3.0), (5.5, 1.9), (5.2, 1.3)], look(p, (math.cos(t), math.sin(t), -0.3), (0, 0, 1)), 10, SINEW, cap=(True, True))
model.point("smoke_core", middle + (0, 0, -20), (0, 0, -1))
model.pivot("core", middle)

# The door: two layers of interlocking plates, light behind the cracks
door = model.part("door")
wall = Plane(matrix(vec(0, 0, -187), vec(-1, 0, 0), vec(0, 0, -1), vec(0, 1, 0)))
rim = Vessel([(-200, 50, 33, 0), (-180, 50, 33, 0)], square=4.0)


def on_door(b, scale=1.0):
    p = rim.points(-187, b, scale)[0]
    return (p[1], -p[0])


BLADES = 12
for layer in (0, 1):
    for k in range(BLADES // 2):
        b0, b1 = (2 * k + layer - 0.12) / BLADES, (2 * k + layer + 1.12) / BLADES
        twist = 0.10
        tip = on_door((b0 + b1) / 2 + twist, 0.07)
        outline = [on_door(b) for b in np.linspace(b0, b1, 5)] + [on_door(b1 + twist * 0.55, 0.45), tip, on_door(b0 + twist * 0.55, 0.42)]
        h = 1.0 + layer * 2.2
        plate(door, wall, outline, [(0, -4 + h, 0), (0, h, 0.4), (0.9, h + 1.4, 0.6), (3.0, h + 1.8, 0)], SHELL, tone=float(rng.uniform(0.25, 0.9)))
        # A horn ridge down the middle of each plate, with teeth at the inner edge
        a, c = on_door((b0 + b1) / 2, 0.93), on_door((b0 + b1) / 2 + twist * 0.8, 0.16)
        ridge = [vec(-(a[1] * (1 - t) + c[1] * t), a[0] * (1 - t) + c[0] * t, -187 - h - 2.4 - 2.2 * math.sin(t * math.pi)) for t in np.linspace(0, 1, 4)]
        rib(door, ridge, 1.9, 1.5, rng, breaks=3, count=7, up=(0, 0, -1))
        for t in (0.3, 0.62):
            e0, e1 = np.array(on_door(b1, 1.0)), np.array(on_door(b1 + twist * 0.55, 0.45))
            q = e0 * (1 - t) + e1 * t
            spike(door, (-q[1], q[0], -187 - h - 1), (-q[1] * 0.86, q[0] * 0.86, -192.5 - h), 1.1, code=HORN, sides=5)
lathe(door, [(0.0, 9), (0.6, 4), (0.7, 0)], look((0, 0, -184.4), (0, 0, -1)), 16, HEART, emit=[1, 1, 1], cap=(False, False))
for k in range(BLADES):
    b = (k + 0.5) / BLADES + 0.03
    p, q = np.array(on_door(b, 0.98)), np.array(on_door(b + 0.06, 0.12))
    seam_light(door, wall, [tuple(p * (1 - t) + q * t) for t in np.linspace(0, 1, 6)], 2.2, 0.9, lift=0.4)
model.point("smoke_door", (0, 0, -195), (0, 0, -1))

for name in ("bay_1", "laser", "launcher", "emitter", "core", "door"):
    print(f"    {name:<18}{model.parts[name].triangles():>7}")
model.pivot("hull", (9.785, 13.507, -1.152))  # whiskers and tendrils must not move it
model.point("tunnel_mouth", (0, 0, -190), (0, 0, -1))
model.point("light_core", (0, 0, 6), (0, 0, -1), 60)
model.point("smoke_hull_1", (40, 62, 0), (0, 1, 0))
model.point("smoke_hull_2", (-50, 58, -120), (0, 1, 0))
model.point("smoke_hull_3", (30, 56, 130), (0, 1, 0))
model.finish(ao_distance=26, ao_samples=48, spill=0.9)
