"""Builds the lightning rod of chapter 7: a tower of 200 m that hangs in the storm.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_rod.py

Below a ribbed mast that ends in a point, above a bare copper spike, and between them the collar:
a white-hot coil behind eight overlapping plates. Zones sit where
src/gameplay/enemies/LightningRod.ts has its volumes.

Parts that code moves: `leaf_1` to `leaf_8` tip outwards about the edge at their foot, like the
petals of a flower that opens. At rest they are closed.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shipkit import BARE, ENGINE, HEART, HOT, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP, Geo, Model, box, lathe, look, matrix, pipe, slab, vec  # noqa: E402
from stormkit import hide, horn, insulator, sleeve, torus, winding  # noqa: E402

model = Model("alien_lightning_rod")
hull = model.part("hull")
rng = np.random.default_rng(7)
AXIS = look((0, 0, 0), (0, 1, 0), (0, 0, 1))
LEAVES = 8


def at(radius, y, turn):
    a = math.radians(turn)
    return vec(math.cos(a) * radius, y, math.sin(a) * radius)


# --- mast -------------------------------------------------------------------------------------

lathe(hull, [(-97, 0.3), (-90, 3.0), (-78, 5.2), (-60, 6.4), (-30, 7.4), (-6, 8.6), (0, 10)], AXIS, 16, codes=[HOT, SECONDARY, MACHINERY, MACHINERY, MACHINERY, SECONDARY], cap=(True, True))
insulator(hull, AXIS, -86, -70, 9.0, 4, 20, 0.6, taper=1.16)
insulator(hull, AXIS, -57, -39, 11.6, 5, 22, 0.62, taper=1.04)
insulator(hull, AXIS, -25, -12, 12.4, 3, 22, 0.64, taper=1.04)
winding(hull, AXIS, -69, -58, 7.6, 5, 24, PRIMARY)
winding(hull, AXIS, -38, -26, 8.6, 5, 24, PRIMARY)
for y in (-63.5, -32.0):  # light in the gap of each winding: a charge on its way up
    lathe(hull, [(y - 0.5, 9.2), (y - 0.45, 9.75), (y + 0.45, 9.75), (y + 0.5, 9.2)], AXIS, 24, STRIP, emit=[0.3, 0.8, 0.8, 0.3], cap=(False, False))
# Ribs: six long bows of black iron with a copper edge
for k in range(6):
    t = 60 * k + 15
    d = at(1, 0, t)
    side = at(1, 0, t + 90)
    path = [at(2.6, -99, t), at(9.6, -86, t), at(13.4, -62, t), at(14.2, -34, t), at(14.8, -12, t), at(17.6, 1, t)]
    widths = [0.5, 1.5, 1.9, 2.0, 2.2, 2.6]

    def rib(u, v, depth, path=np.array(path), widths=widths, d=d, side=side):
        x = v * (len(path) - 1)
        i = min(int(x), len(path) - 2)
        f = x - i
        f2 = f * f * (3 - 2 * f)
        p = path[i] * (1 - f2) + path[i + 1] * f2
        p[1] = path[i][1] * (1 - f) + path[i + 1][1] * f
        w = widths[i] * (1 - f) + widths[i + 1] * f
        return p + side * (u - 0.5) * w + d * (0.9 - depth)

    hide(hull, rib, [0, 0.22, 0.78, 1], np.linspace(0, 1, 13), 3.0, SECONDARY, SECONDARY, SECONDARY, tone=0.35 + 0.1 * (k % 3))
    for v in (0.28, 0.50, 0.72):
        p = rib(0.5, v, 1.2)
        box(hull, (3.2, 3.0, 4.2), matrix(p, side, d, vec(0, 1, 0)), 0.35, PRIMARY if k % 2 else SECONDARY)
        slab(hull, (0.9, 0.9, 6.0), matrix(p - d * 3.4, side, vec(0, 1, 0), d), BARE)
    pipe(hull, [rib(0.5, 0.05, -0.5), rib(0.5, 0.25, -0.7), rib(0.5, 0.5, -0.7), rib(0.5, 0.75, -0.7), rib(0.5, 0.97, -0.5)], 0.42, 6, PRIMARY, smooth=1)
# Roots that hang from the point and taste the gas
for k in range(5):
    t = 72 * k
    whip = horn(hull, [at(3.0, -90, t), at(8.0, -95, t + 12), at(9.6, -103, t + 26), at(6.4, -111 + 4 * (k % 2), t + 40)], [0.8, 0.65, 0.42, 0.10], PRIMARY, 6, 0.4, (0.3, 0.2, 0.9))
    sleeve(hull, whip, 0.45, 0.6, 1.2, SECONDARY, STRIP, 0.7, 7)
# Shoulder: the plate the collar stands on
lathe(hull, [(-7, 12.0), (-3.0, 18.8), (-1.6, 20.4), (0.2, 20.4), (0.8, 19.6), (0.8, 12)], AXIS, 32, codes=[SECONDARY, SECONDARY, PRIMARY, BARE, SECONDARY], wear=[0, 0.4, 1, 1, 0.8, 0], cap=(False, False))
# Head: what holds the plates from above, foot of the spike
lathe(hull, [(43.2, 8.0), (43.6, 12.8), (45.0, 13.6), (46.6, 13.0), (48.4, 9.0), (51.0, 6.4)], AXIS, 28, codes=[SECONDARY, SECONDARY, PRIMARY, SECONDARY, SECONDARY], wear=[0, 0.6, 1, 1, 0.5, 0.5], cap=(True, True))
insulator(hull, AXIS, 50.5, 59.0, 7.6, 3, 20, 0.55, taper=0.86)
for k in range(8):
    t = 45 * k + 22.5
    box(hull, (2.2, 2.4, 3.0), matrix(at(12.2, 46.4, t), at(1, 0, t + 90), vec(0, 1, 0), at(1, 0, t)), 0.3, (SECONDARY, PRIMARY)[k % 2])

# --- spike ------------------------------------------------------------------------------------

lathe(hull, [(58.5, 3.6), (60, 4.4), (62, 4.4), (62.6, 3.4), (74, 2.7), (74.4, 3.6), (75.8, 3.6), (76.2, 2.5), (88, 1.7), (88.4, 2.4), (89.6, 2.4), (90, 1.5), (101, 0.08)], AXIS, 12,
      codes=[SECONDARY, PRIMARY, SECONDARY, PRIMARY, BARE, SECONDARY, BARE, PRIMARY, BARE, SECONDARY, BARE, HOT], wear=[0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0], cap=(False, True), tone=0.6)  # fmt: skip
for k in range(4):  # vanes that wind around it
    path = [at(3.2, 62, 90 * k), at(5.0, 69, 90 * k + 30), at(3.8, 80, 90 * k + 70), at(1.8, 91, 90 * k + 105)]
    horn(hull, path, [0.55, 0.62, 0.42, 0.12], HOT, 6, 0.3, (0.2, 0.1, 1))
for y, reach, turn in ((75, 8.6, 0), (89, 5.6, 40)):  # crowns of points: the lightning picks one of them
    for k in range(5):
        t = 72 * k + turn
        horn(hull, [at(2.6, y, t), at(reach * 0.75, y + 0.6, t + 8), at(reach, y + 5.5, t + 14)], [0.55, 0.42, 0.06], PRIMARY, 6, 0.5, (0.1, 0.2, 1))

# --- collar: the coil ---------------------------------------------------------------------------

coil = model.part("collar")
lathe(coil, [(0.6, 9.5), (4, 9.5), (4.4, 7.2), (39.6, 7.2), (40, 9.5), (43.4, 9.5)], AXIS, 18, codes=[SECONDARY, SECONDARY, HEART, SECONDARY, SECONDARY], emit=[0, 0, 1, 1, 0, 0], cap=(False, False))
for i, y in enumerate(np.linspace(7.0, 37.0, 7)):  # white-hot turns on copper brackets
    r = 13.2 + 2.6 * math.cos((y - 22) / 18)
    torus(coil, AXIS, y, r, 1.55, 28, 8, ENGINE, wear=0)
# `torus` paints no light on its outside: the turns are lights as a whole
for i, face in enumerate(coil.f):
    if coil.code[i] == ENGINE:
        for v in face:
            y = coil.v[v][1]
            coil.emit[v] = 0.50 + 0.35 * math.cos((y - 22) / 13)
for k in range(8):  # brackets
    t = 45 * k
    d, side = at(1, 0, t), at(1, 0, t + 90)
    slab(coil, (1.5, 38.5, 2.2), matrix(at(13.6, 22, t), side, vec(0, 1, 0), d), SECONDARY)
    for y in np.linspace(9.5, 34.5, 6):
        slab(coil, (2.3, 1.5, 7.6), matrix(at(13.4, y, t), side, vec(0, 1, 0), d), RUBBER)
torus(coil, AXIS, 2.0, 15.2, 1.4, 28, 8, PRIMARY)
torus(coil, AXIS, 41.8, 13.0, 1.2, 28, 8, PRIMARY)
model.pivot("collar", (0, 22, 0))

# --- collar: the plates -------------------------------------------------------------------------

for k in range(LEAVES):
    name = f"leaf_{k + 1}"
    geo = model.part(name)
    t0 = 45 * k
    # Height above the foot -> distance from the axis: a bud, fullest below the middle
    ys, rs = np.array([0.8, 6, 14, 22, 31, 39, 45.6]), np.array([19.6, 22.6, 24.2, 23.6, 21.0, 16.8, 12.6])

    def leaf(u, v, depth, t0=t0):  # u across, one edge under the neighbour, the other over it
        y = 0.8 + 44.8 * v
        half = 31.0 * (1 - 0.42 * max(0.0, v - 0.72) / 0.28) if v > 0.72 else 31.0
        return at(float(np.interp(y, ys, rs)) + 0.85 * u - depth, y, t0 + u * half)

    us, vs = [-1, -0.9, -0.45, 0, 0.45, 0.9, 1], [0, 0.03, 0.15, 0.3, 0.46, 0.62, 0.76, 0.9, 0.97, 1]
    # Copper inside: open, they throw the light of the coil out into the storm
    hide(geo, leaf, us, vs, 0.8, SECONDARY, PRIMARY, PRIMARY, edge=1, tone=0.3 + 0.12 * (k % 4))
    # Ribs on its back, cast in one piece with it, and a slit of light where the plate is thin
    for u in (-0.55, 0.0, 0.55):
        def spine(a, v, depth, u=u, leaf=leaf):
            v = 0.06 + 0.86 * v
            return leaf(u + (a - 0.5) * 0.11 * (1.2 - 0.5 * v), v, depth - 1.5 * math.sin(math.pi * min(1, 0.12 + v)) ** 0.5)

        hide(geo, spine, [0, 0.25, 0.75, 1], np.linspace(0, 1, 8), 2.0, SECONDARY if u else PRIMARY, SECONDARY if u else PRIMARY, SECONDARY, tone=0.5)
    for u in (-0.28, 0.28):
        isle = Geo.new_isle()
        rows = [[geo.vert(leaf(u + d * 0.022 * math.sin(math.pi * f), 0.22 + 0.5 * f, -0.12), 0, e * 0.55) for d, e in ((-1, 0.4), (0, 1), (1, 0.4))] for f in np.linspace(0.04, 0.96, 7)]
        for a, b in zip(rows, rows[1:]):
            for i in range(2):
                q = (a[i], a[i + 1], b[i + 1], b[i])
                if np.dot(np.cross(geo.v[q[1]] - geo.v[q[0]], geo.v[q[2]] - geo.v[q[0]]), at(1, 0, t0)) > 0:
                    q = q[::-1]
                geo.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)
    hinge = at(19.0, 1.0, t0)
    lathe(geo, [(-4.6, 0.9), (-4.3, 1.25), (4.3, 1.25), (4.6, 0.9)], look(hinge, at(1, 0, t0 + 90)), 9, BARE, wear=[1, 1, 1, 1])
    for s in (-1, 1):
        box(geo, (2.0, 2.6, 2.8), matrix(hinge + at(1, 0, t0 + 90) * s * 5.6 + (0, 0.6, 0), at(1, 0, t0 + 90), vec(0, 1, 0), at(1, 0, t0)), 0.3, SECONDARY)
    model.pivot(name, hinge)

model.point("muzzle_collar", (0, 22, 25), (0, 0, 1))
model.point("muzzle_tip", (0, 96, 0), (0, 1, 0))
model.point("light_collar", (0, 22, 0), (0, 1, 0), 160)
model.point("smoke_collar", (0, 40, 0), (0, 1, 0))
model.point("smoke_hull", (0, -30, 0), (0, 1, 0))
for part, content in model.parts.items():
    print(f"    {part:<12}{content.triangles():>7}")
model.finish(ao_distance=8, ao_samples=64)
