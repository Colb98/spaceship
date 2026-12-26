"""Builds what is solid on Mycelion, the boss of chapter 4: teeth, thorns, shelves and roots.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/mycelion_crown.py

The body itself breathes, so LivingTunnelView draws it from the plan in src/world/gen/places/stomach.ts.
This model stands in the same place, its origin in the middle of the stomach, the maw towards -Z.
Everything here has its foot deep in the skin, which swells by 15 m either way. Nothing reaches into
the way of a ship, 80 m wide at the lips, or hides a node.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import finekit  # noqa: E402
from alienkit import Blade, Sweep, blade, rib, shells, spike  # noqa: E402
from shipkit import HORN, SINEW, STRIP, Model, Surface, lathe, look, pipe, unit, vec  # noqa: E402

model = Model("mycelion_crown", fine=0.3)
hull = model.part("hull")
rng = np.random.default_rng(404)

# As in stomach.ts: metres behind the lips, free radius
PROFILE = [(0, 80), (24, 54), (50, 37), (80, 42), (140, 86), (200, 106), (260, 106), (320, 84), (370, 40), (400, 7)]
HEART_ALONG = 230
BODY = 42  # thickness of the skin around the hollow, as in LivingTunnelView.ts
NODES = [(i / 6 * 2 * math.pi + 0.5, -62 if i % 2 == 0 else 66) for i in range(6)]


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def radius(along):
    along = np.asarray(along, float)
    out = np.full(along.shape, 80.0)
    for (a0, r0), (a1, r1) in zip(PROFILE, PROFILE[1:]):
        out = np.where(along > a0, r0 + (r1 - r0) * smooth((along - a0) / (a1 - a0)), out)
    return out


class Skin(Surface):
    """The outside of the body, at rest. a is z, b the turn from 0 to 1; `inside` is the throat."""

    eps = (0.2, 1e-3)

    def __init__(self, grown=BODY):
        self.grown = grown

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        along = a + HEART_ALONG
        r, t = radius(along) + self.grown, b * 2 * math.pi
        return np.stack([np.cos(t) * r, np.sin(t) * r - 30 * (1 - smooth((along - 20) / 180)), a], -1)

    def at(self, a, b):
        p, n = super().at(a, b)
        a = np.broadcast_to(np.atleast_1d(np.asarray(a, float)), (len(p),))
        out = p - np.stack([np.zeros(len(p)), -30 * (1 - smooth((a + HEART_ALONG - 20) / 180)), a], -1)
        flip = np.sign(np.sum(n * out, -1, keepdims=True)) * (1 if self.grown > 0 else -1)
        return p, n * np.where(flip == 0, 1, flip)


SKIN, THROAT = Skin(), Skin(-1.0)
LIPS = vec(0, -30, 0)


def count(label, before=[0]):  # noqa: B006
    now = hull.triangles()
    print(f"    {label:<18}{now - before[0]:>7}")
    before[0] = now


def round_mouth(turn):
    return vec(math.cos(turn), math.sin(turn), 0)


def clear_of_nodes(z, b, metres=44):
    p = SKIN.points(z, b)[0]
    return all(np.linalg.norm(p - SKIN.points(nz, a / (2 * math.pi))[0]) > metres for a, nz in NODES)


def gum(p, way, r, tone=0.5):
    """Flesh that swells around the foot of a tooth."""
    lathe(hull, [(-r * 1.6, r * 1.9), (-r * 0.1, r * 1.75), (r * 0.55, r * 1.35), (r * 0.8, r * 1.0), (r * 0.5, r * 0.8)], look(p, way, (0.1, 0.2, 1)), 12, SINEW,
          cap=(False, False), tone=tone)  # fmt: skip


# --- maw: a crown of hooks, teeth on the lips, rasps down the throat ------------------------

for k in range(20):
    t = 2 * math.pi * (k + rng.uniform(-0.14, 0.14)) / 20
    out, long = round_mouth(t), rng.uniform(0.8, 1.25) * (1.2 if k % 5 == 0 else 1.0)
    path = [LIPS + out * r + (0, 0, z) for r, z in ((110, -236), (124 + 4 * long, -252 - 12 * long), (120, -262 - 34 * long), (101, -262 - 56 * long), (86, -258 - 62 * long))]
    hook = Sweep([(p, 9.5 * long * w, 7.6 * long * w) for p, w in zip(path, (1.0, 0.92, 0.70, 0.40, 0.03))], up=out, keel=1.0)
    shells(hull, hook, [0.0, 0.30, 0.56, 1.0], count=12, flare=0.045, rng=rng, code=HORN)
    gum(path[0] + out * 3 - (0, 0, 8), unit(path[1] - path[0]), 8.2 * long)
for k in range(34):  # teeth on the inner lip, two lengths in turn
    t = 2 * math.pi * (k + 0.5 + rng.uniform(-0.2, 0.2)) / 34
    out, long = round_mouth(t), (25, 16)[k % 2] * rng.uniform(0.85, 1.15)
    root = LIPS + out * (93 if k % 2 else 97) + (0, 0, -248 if k % 2 else -254)
    way = unit(-out * 0.55 + (0, 0, -0.85))
    spike(hull, root - way * 5, root + way * long, 3.6 if k % 2 else 4.8, code=HORN, bend=out * 2.6, tone=float(rng.uniform(0.45, 0.8)))
    gum(root, way, 4.0 if k % 2 else 5.2)
for row, (along, teeth) in enumerate(((8, 30), (18, 26), (28, 22), (38, 18))):
    for k in range(teeth):
        t = 2 * math.pi * (k + 0.5 * (row % 2) + rng.uniform(-0.15, 0.15)) / teeth
        p = THROAT.points(along - HEART_ALONG, t / (2 * math.pi))[0]
        way = unit(-round_mouth(t) + (0, 0, 0.75))  # they point down the throat: nothing comes back out
        spike(hull, p + round_mouth(t) * 9, p + way * (9.5 - row), 2.6 - 0.25 * row, code=HORN, bend=(0, 0, -1.2), tone=0.6)
count("maw")

# --- mantle: a ruff of gills behind the lips, like the ring of a mushroom -------------------

for layer, (lobes, z0, reach, lean) in enumerate(((15, -166, 58, 40), (13, -146, 46, 22))):
    for k in range(lobes):
        t = 2 * math.pi * (k + 0.5 * layer + rng.uniform(-0.1, 0.1)) / lobes
        out, side = round_mouth(t), vec(-math.sin(t), math.cos(t), 0)
        foot = SKIN.points(z0, t / (2 * math.pi))[0] - out * 14
        size, wide = rng.uniform(0.82, 1.18), 2 * math.pi * (radius(z0 + HEART_ALONG) + BODY) / lobes * 0.66
        rows = []
        for share, girth, rise, fall in ((0, 0.62, 0, 0), (0.3, 0.9, 0.36, 0.10), (0.62, 1.15, 0.72, 0.36), (0.88, 0.92, 0.98, 0.80), (1.0, 0.36, 1.02, 1.05)):
            mid = foot + out * (14 + rise * reach * size) + (0, 0, -fall * lean * size) + side * 5 * math.sin(k * 2.4) * share
            rows.append((mid - side * wide * girth, mid + side * wide * girth, 7.5 - 5.5 * share, 5.0 * math.sin(share * 3)))
        leaf = Blade(rows, up=(0, 0, -1), keel=0.9, front=0.0)
        blade(hull, leaf, 22, 13, SINEW, float(rng.uniform(0.3, 0.7)))
        for j in range(7):  # gills on the face, bright at the edge
            b = 0.5 * (j + 1) / 8
            line = [leaf.points(a, b)[0] + leaf.at(a, b)[1][0] * 0.4 for a in np.linspace(0.08, 0.93 - 0.02 * abs(j - 3) ** 1.5, 6)]
            pipe(hull, line, 1.0 - 0.08 * abs(j - 3), 7, HORN if j % 3 == 0 else SINEW, 0.6)
        for b in np.linspace(0.06, 0.44, 5):
            finekit.lens(hull, leaf, 0.90, b, float(rng.uniform(1.6, 2.8)), STRIP, float(rng.uniform(0.25, 0.7)), 0.2)
count("mantle")

# --- sockets: claws that hold the amber nodes and leave them open to the front --------------

for i, (turn, z) in enumerate(NODES):
    out = round_mouth(turn)
    seat = out * (float(radius(z + HEART_ALONG)) + 48) + (0, 0, z)
    m = look(seat, out)
    lathe(hull, [(-14, 40), (-4, 35), (4, 30), (8, 26.5), (6, 22), (-2, 19), (-9, 0)], m, 26, codes=[SINEW, SINEW, SINEW, SINEW, SINEW, SINEW], cap=(False, False), tone=0.4)
    for k in range(9):
        t = 2 * math.pi * (k + 0.5 + rng.uniform(-0.1, 0.1)) / 9
        a, n = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t), m[:3, 2]
        high = rng.uniform(19, 29)
        rib(hull, [seat + a * 33 - n * 9, seat + a * 35 + n * high * 0.42, seat + a * 32 + n * high * 0.85, seat + a * 25 + n * high * 1.15], 4.4, 3.4, rng, breaks=3, count=8, up=a, tip=0.8)
    for k in range(11):  # cords from the socket into the skin
        t = 2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / 11
        a, n = m[:3, 0] * math.cos(t) + m[:3, 1] * math.sin(t), m[:3, 2]
        far = 66 * rng.uniform(0.8, 1.3)
        b = (turn + float(a @ vec(-out[1], out[0], 0)) * far / 150) / (2 * math.pi)
        tip = SKIN.points(z + a[2] * far, b)[0]
        pipe(hull, [seat + a * 27 + n * 4, seat + a * 40 + n * 4, seat * 0.35 + tip * 0.65 + a * 6 + n * 4, tip - n * 8], rng.uniform(1.8, 3.2), 9, SINEW, smooth=2)
count("sockets")

# --- thorns, shelves, vents and warts on the skin -------------------------------------------

for i in range(6):
    turn = NODES[i][0] + math.pi / 6
    for k, z in enumerate((-96, -58, -14, 34, 84, 122)):
        a = turn + rng.uniform(-0.07, 0.07)
        p, n = (q[0] for q in SKIN.at(z, a / (2 * math.pi)))
        high = (34, 58, 74, 66, 50, 34)[k] * rng.uniform(0.8, 1.2)
        side = vec(-math.sin(a), math.cos(a), 0) * rng.uniform(-9, 9)
        rib(hull, [p - n * 16, p + n * high * 0.4 + (0, 0, 3), p + n * high * 0.8 + side * 0.5 + (0, 0, high * 0.2), p + n * high + side + (0, 0, high * 0.62)], 8.2, 6.6, rng, breaks=4, count=9,
            up=(0, 0, 1), code=HORN if (i + k) % 3 else SINEW, tip=0.7)  # fmt: skip
        gum(p, unit(n + (0, 0, 0.1)), 8.5, 0.35)
for _ in range(46):  # shelves of fungus, in steps above one another
    z, b = rng.uniform(-120, 135), rng.uniform(0, 1)
    if not clear_of_nodes(z, b, 62):
        continue
    for step in range(int(rng.integers(2, 5))):
        r = float(rng.uniform(7, 15)) * (1 - 0.13 * step)
        m = SKIN.frame(z + rng.normal(0, 5), b + rng.normal(0, 0.012), -1.0)
        up, n, ahead = m[:3, 0], m[:3, 1], m[:3, 2]
        tilt = unit(ahead + n * 0.25)
        place = m[:3, 3] + ahead * step * r * 0.55
        lathe(hull, [(-r * 0.05, r * 0.2), (-r * 0.22, r * 0.75), (0, r * 1.02), (r * 0.12, r), (r * 0.20, r * 0.8), (r * 0.14, r * 0.45), (r * 0.22, r * 0.2)],
              look(place + n * r * 0.15, tilt, n), 20, codes=[SINEW, SINEW, HORN, SINEW, HORN, HORN], cap=(True, True), tone=float(rng.uniform(0.2, 0.8)), squash=(1.25, 1))  # fmt: skip
        del up
for _ in range(26):  # vents that breathe spores
    z, b = rng.uniform(-110, 140), rng.uniform(0, 1)
    if not clear_of_nodes(z, b, 58):
        continue
    p, n = (q[0] for q in SKIN.at(z, b))
    r = float(rng.uniform(4, 8.5))
    m = look(p - n * 3, unit(n + rng.normal(0, 0.16, 3)))
    lathe(hull, [(-8, r * 2.3), (3, r * 1.7), (r * 1.3, r * 1.05), (r * 1.75, r * 0.95), (r * 1.7, r * 0.66), (r * 0.9, r * 0.5)], m, 16, SINEW, cap=(False, False), tone=0.45)
    lathe(hull, [(r * 0.8, r * 0.56), (r * 1.0, r * 0.4), (r * 0.95, 0)], m, 14, STRIP, emit=[0.10, 0.22, 0.30], cap=(False, False))
for _ in range(330):  # warts and lights between them
    z, b = rng.uniform(-150, 160), rng.uniform(0, 1)
    if not clear_of_nodes(z, b, 36):
        continue
    if rng.random() < 0.45:
        finekit.lens(hull, SKIN, z, b, float(rng.uniform(1.8, 4.2)), STRIP, float(rng.uniform(0.2, 0.7)), 9.0)
        continue
    p, n = (q[0] for q in SKIN.at(z, b))
    r = float(rng.uniform(2.5, 6))
    lathe(hull, [(-9, r * 1.7), (4, r * 1.25), (4 + r * 0.6, r * 0.8), (4 + r * 0.8, r * 0.3), (4 + r * 0.72, 0)], look(p, unit(n + rng.normal(0, 0.12, 3))), 10, codes=[SINEW, SINEW, HORN, HORN], cap=(False, False),
          tone=float(rng.uniform(0.2, 0.8)))  # fmt: skip
count("skin")

# --- cords from the lips to the back, and the roots that hold it ----------------------------

for k in range(18):
    turn, sway, r = (k + rng.uniform(-0.25, 0.25)) / 18, rng.uniform(0.008, 0.026), rng.uniform(2.6, 4.8)
    zs = np.linspace(-205, rng.uniform(90, 165), 16)
    bs = turn + sway * np.sin(zs * 0.021 + k * 1.9)
    path = [SKIN.points(z, b)[0] + SKIN.at(z, b)[1][0] * 5.5 * math.sin(z * 0.06 + k) for z, b in zip(zs, bs)]
    pipe(hull, path, r, 9, SINEW, float(rng.uniform(0.3, 0.7)))
    j = int(rng.integers(5, 10))
    twig = [path[j]] + [SKIN.points(zs[j] + 14 * q, bs[j] + 0.018 * q * (1 if k % 2 else -1))[0] + SKIN.at(zs[j], bs[j])[1][0] * 2.5 for q in (1, 2, 3)]
    pipe(hull, twig, r * 0.6, 8, SINEW, smooth=1)
for k in range(20):
    turn = 2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / 20
    z0 = rng.uniform(96, 138)
    p, n = (q[0] for q in SKIN.at(z0, turn / (2 * math.pi)))
    out, side, long = round_mouth(turn), vec(-math.sin(turn), math.cos(turn), 0), rng.uniform(110, 210)
    w = rng.uniform(-1, 1)
    path = [p - n * 14, p + out * 16 + (0, 0, long * 0.22), p - out * 12 + side * 22 * w + (0, 0, long * 0.52), p - out * 26 + side * 12 * w + (0, 0, long * 0.8), p - out * 8 - side * 30 * w + (0, 0, long * 1.02)]
    rib(hull, path, rng.uniform(8, 13), rng.uniform(7, 11), rng, breaks=6, count=10, up=out, flare=0.06, code=SINEW, tip=1.3)
# The hollow ends in a hole that nobody should look into: flesh is drawn together over it.
knot = [(150, 78), (172, 72), (188, 58), (194, 40), (188, 24), (196, 14), (204, 7), (206, 0)]
lathe(hull, knot, None, 40, SINEW, cap=(False, False), tone=0.4)
for k in range(22):
    t = 2 * math.pi * k / 22
    pipe(hull, [round_mouth(t + 0.10 * j) * r + (0, 0, z) for j, (z, r) in enumerate(((150, 86), (172, 79), (189, 63), (198, 42), (197, 22), (207, 8)))], 5.4 - 1.2 * (k % 2), 9, SINEW, float(rng.uniform(0.3, 0.7)), smooth=1)
count("cords and roots")

model.point("light_core", (0, 15, 0), (0, 0, -1), 60)
model.finish(ao_distance=24, ao_samples=48, spill=0.8)
