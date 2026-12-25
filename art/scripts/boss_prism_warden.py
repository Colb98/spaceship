"""Builds the Prism Warden, the boss of chapter 5: a cut gem as large as a cathedral.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_prism_warden.py

A round shell of six petals hides a living heart. A spire stands above it and one below, and
flying buttresses of black glass run from their feet to the four prisms around the waist. Zones
sit where src/gameplay/enemies/PrismWarden.ts has their volumes.

It turns about y, and which way tells the real one from its images. So nothing here is the same
when turned the other way: whatever lies farther out also lies farther round, like the blades of a
turbine that trail behind the wheel. In this file `turn` is the angle about y from +x towards +z.
The Warden spins against it (positive yaw), so blades trail towards larger angles.

Parts that code moves: `door_1` to `door_6`, each about an upright hinge, all by the same yaw.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, core, shells  # noqa: E402
from prismkit import CLEAR, OBSIDIAN, Solid, _put, bar, bipyramid, gem, grown, shard  # noqa: E402
from shipkit import HEART, HORN, LENS, SINEW, STRIP, Geo, Model, lathe, look, unit, vec  # noqa: E402

model = Model("boss_prism_warden")
rng = np.random.default_rng(278)
hull = model.part("hull")

STONE = CLEAR.but(edge=0.5, low=0.0, high=0.80, gamma=2.6, second=0.13, rim=0.85, veils=2, black=0.05, least=0.010)
SHELL_STONE = STONE.but(edge=0.5, high=0.66, gamma=3.2, second=0.10, rim=0.45, veils=2, black=0.085, least=0.014, depth=1)
GLASS = OBSIDIAN.but(edge=0.42, high=0.14, black=0.09, rim=0.75, veils=0)
PETALS = 6
HINGE = 55.0
FIRST = 19.0  # with it the open blades (66 degrees of yaw) stand clear of prisms and buttresses


def at(radius, y, turn):
    """Point at a distance from the axis; `turn` in degrees."""
    a = math.radians(turn)
    return vec(math.cos(a) * radius, y, math.sin(a) * radius)


# --- shell ------------------------------------------------------------------------------------


def petal(index):
    """One sixth of the shell: six long stones on a plate of black glass. It starts low, under the
    edge of its neighbour, and ends high, so that the closed shell is a ratchet."""
    name = f"door_{index + 1}"
    geo = model.part(name)
    start = FIRST + 60 * index

    def shell(across, up, depth=0.0):
        """`across` 0 at the hinge, 1 at the free edge; `up` the latitude in degrees."""
        r = 51.5 + 8.5 * across - depth
        a = math.radians(up)
        return at(r * math.cos(a), r * math.sin(a), start + 60 * across + up * 0.42)

    # Two columns of stones that wind from pole to pole. Only the seams along them let light out.
    for column, (left, right) in enumerate(((0.015, 0.47), (0.505, 0.93))):
        cuts = ([-61, -27, 14, 61], [-61, -12, 30, 61])[column]
        for low, high in zip(cuts, cuts[1:]):
            tilt = 5.0  # the joints between them run across at an angle
            corners = [(left, low - tilt * (low > -60)), (right, low + tilt * (low > -60)), (right, high + tilt * (high < 60)), (left, high - tilt * (high < 60))]
            middle = np.mean(corners, 0)
            points = [shell(a, b, 5.0) for a, b in corners]
            points += [shell(a, b, 0.4) for a, b in corners] + [shell(a, (low + high) / 2, 0.2) for a in (left, right)]
            for (a, b), k, lift in zip(corners, (0.30, 0.50, 0.30, 0.50), (1.6, 4.2, 1.6, 4.2)):
                p = middle + (np.array((a, b)) - middle) * (k, 0.62)
                points.append(shell(p[0], p[1], -lift))
            out = unit(shell(middle[0], middle[1]))
            gem(geo, Solid(points, 2.5), rng, SHELL_STONE, skip=lambda n, _p, out=out: np.dot(n, out) < -0.7)
    # Behind the stones: warm light for the seams. The inner side is a hall of golden mirrors.
    nu, nv = 5, 9
    for depth, inside in ((7.5, False), (11.0, True)):
        isle = Geo.new_isle()
        grid = [[shell(u, v, depth) for u in np.linspace(0.0, 0.97, nu)] for v in np.linspace(-60, 60, nv)]
        for j in range(nv - 1):
            for i in range(nu - 1):
                quad = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
                out = sum(quad) / 4
                if not inside:
                    _put(geo, quad[:3], 0.5, STRIP, isle, out)
                    _put(geo, [quad[0], quad[2], quad[3]], 0.5, STRIP, isle, out)
                    continue
                peak = out - unit(out) * float(rng.uniform(0.4, 1.6)) + rng.normal(0, 0.8, 3)
                level = math.cos(math.radians(-60 + 120 * (j + 0.5) / (nv - 1))) ** 1.5
                for t in range(4):
                    k = float(rng.choice([0.0, 0.10, 0.22, 0.42], p=[0.35, 0.3, 0.2, 0.15])) * level
                    _put(geo, [quad[t], quad[(t + 1) % 4], peak], (k * 0.3, k * 0.6, k), STRIP if k > 0.02 else LENS, isle, -out)
    # Rims of the plate, so that it is solid when it swings out
    for u, code in ((0.0, LENS), (0.97, LENS)):
        isle = Geo.new_isle()
        for v0, v1 in zip(np.linspace(-60, 60, 7), np.linspace(-60, 60, 7)[1:]):
            a, b = shell(u, v0), shell(u, v1)
            _put(geo, [shell(u, v0, 11), a, b, shell(u, v1, 11)], 0, code, isle, np.cross(unit(a), vec(0, 1, 0)) * (1 if u > 0.5 else -1) * (-1 if np.dot(np.cross(unit(a), vec(0, 1, 0)), shell(1, 0) - shell(0, 0)) < 0 else 1))
    for v in (-60.5, 60.5):
        isle = Geo.new_isle()
        for u0, u1 in zip(np.linspace(0, 0.97, 4), np.linspace(0, 0.97, 4)[1:]):
            _put(geo, [shell(u0, v, 11), shell(u0, v, 0.5), shell(u1, v, 0.5), shell(u1, v, 11)], 0, LENS, isle, vec(0, v, 0))
    # Free edge: a blade of black glass from pole to pole, the tooth of the ratchet
    for low, high in ((-61, -21), (-21, 20), (20, 61)):
        half = (low + high) / 2
        proud = 4.5 if abs(half) < 5 else 3.2
        points = [shell(0.94, low, 6), shell(0.94, high, 6), shell(0.94, half, 6), shell(0.93, low, -0.4), shell(0.93, high, -0.4), shell(0.93, half, -1.4), shell(1.0, low, 6), shell(1.0, high, 6), shell(1.0, half, 6),
                  shell(1.035, low, -proud * 0.45), shell(1.035, high, -proud * 0.45), shell(1.05, half, -proud)]  # fmt: skip
        gem(geo, Solid(points, 1.0), rng, GLASS.but(rim=1.0, edge=0.55))
    model.pivot(name, at(HINGE, 0, start))


# --- heart ------------------------------------------------------------------------------------


def heart():
    """Plasma in a cage of horn and sinew: warm, lopsided and alive in all that cold geometry."""
    geo = model.part("core")
    around, along = 24, 14
    isle = Geo.new_isle()
    rings = []
    for j in range(along + 1):
        a = math.pi * j / along
        ring = []
        for i in range(around):
            t = 2 * math.pi * i / around
            d = vec(math.sin(a) * math.cos(t), math.cos(a), math.sin(a) * math.sin(t))
            swell = 1 + 0.10 * math.sin(3 * d[0] + 2.2 * d[1] + 0.6) + 0.09 * math.sin(4.2 * d[2] - 2 * d[1]) + 0.05 * math.sin(7 * d[1] + 3 * d[2])
            ring.append(geo.vert(d * 26.0 * swell * vec(1.04, 0.98, 0.94), 0, 1))
        rings.append(ring)
    for p, q in zip(rings, rings[1:]):
        geo.strip(p, q, HEART, isle)
    # Ribs of horn wind around it from pole to pole
    for k in range(5):
        t0 = 72 * k + 10 * math.sin(k * 2.1)
        path = [at(31.5 * math.sin(math.radians(a)), 31.5 * math.cos(math.radians(a)), t0 + (a - 90) * 0.62 + 6 * math.sin(a * 0.05 + k)) for a in np.linspace(12, 168, 9)]
        size = [0.7, 1.3, 1.7, 1.9, 1.8, 1.9, 1.7, 1.3, 0.7]
        limb = Sweep([(p, s, s * 0.8) for p, s in zip(path, size)], up=(0.31, 0.2, 0.93), keel=1.1)
        shells(geo, limb, [0.0, 0.18, 0.34, 0.5, 0.66, 0.82, 1.0], count=6, flare=0.16, rng=rng, code=HORN, light=True)
    # Vessels that cross between the ribs
    for k in range(9):
        t0, y = rng.uniform(0, 360), rng.uniform(-0.7, 0.7)
        path = []
        for i in range(6):
            a = math.asin(np.clip(y + 0.10 * math.sin(i * 1.7 + k), -0.95, 0.95))
            r = 28.0 + 1.8 * math.sin(i * 2.3 + k)
            path.append(at(r * math.cos(a), r * math.sin(a) + i * 1.5 - 4, t0 + i * 17))
        core(geo, Sweep([(p, 0.9 - 0.10 * i, 0.9 - 0.10 * i) for i, p in enumerate(path)], keel=1.0, up=(0.2, 0.9, 0.3)), 5, 8, 1.0, SINEW)
    # Splinters at the poles hold it in its place
    for s in (1, -1):
        for k in range(5):
            t = 72 * k + 20
            grown(geo, at(15, s * 36, t - 20), at(7, s * 21.5, t + 12), 3.0, rng, STONE.but(edge=0.22, depth=1, veils=1, high=1.0), 5, point=0.6)
    model.pivot("core", (0, 0, 0))


# --- spires, collars and buttresses -------------------------------------------------------------


def spire(s):
    """A cathedral of parallel points around one tall stone, each lower than the last and wound on
    around it, and a crown of smaller ones that lean out and round."""
    axis = vec(0, s, 0)
    big = STONE.but(edge=0.6, least=0.006, high=0.9, gamma=2.4)
    rise = lambda low, high: lambda p: 0.45 + 0.75 * np.clip((np.abs(p[:, 1]) - low) / (high - low), 0, 1) ** 1.5  # noqa: E731
    gem(hull, shard(axis * 50, at(1.5, s * 139, 60), 13.0, rng, 6, taper=0.60, point=0.30, foot=1.0, twist=20, turn=0), rng, big, fade=rise(50, 139))
    for k, (reach, r, size) in enumerate(((121, 7.5, 7.4), (110, 9.0, 6.8), (102, 10.0, 6.4), (92, 11.4, 6.0), (84, 13.0, 5.6))[:4 if s < 0 else 5]):
        t = 74 * k + (0 if s > 0 else 40)
        gem(hull, shard(at(r + 2.5, s * 50, t - 16), at(r - 3.0, s * reach, t + 14), size, rng, 6, taper=0.78, point=0.24, foot=1.0, twist=12), rng, big.but(edge=0.45, depth=1), fade=rise(50, reach))
    for k in range(7):
        t = 360 * k / 7 + (0 if s > 0 else 25)
        reach = (40, 24, 33, 20, 43, 26, 30)[k] * (1.0 if s > 0 else 1.12)
        grown(hull, at(12, s * 54, t), at(26 + reach * 0.16, s * (54 + reach), t + 30), 6.2 if reach > 34 else 4.6, rng, STONE.but(edge=0.4, depth=1, second=0.2), 6, low=0.4, twist=14, point=0.42)
    # Collar: six blocks of black glass that overlap, warm light under them
    for k in range(6):
        a, b = 60 * k, 60 * k + 66
        points = [at(r, s * y, t) for t, dr in ((a, -1.5), ((a + b) / 2, 1.0), (b, 1.8)) for r, y in ((15, 51.0), (15, 58.0), (26 + dr, 50.0), (28 + dr, 54.0), (23 + dr, 60.5))]
        gem(hull, Solid(points, 1.0), rng, GLASS)
    # Its underside: a rose window of dark glass around a ring of warm light
    lathe(hull, [(50.6, 25.6), (49.4, 23.0), (48.4, 21.0), (48.4, 19.4), (48.8, 18.6), (45.5, 0.0)], look((0, 0, 0), axis, (0, 0, 1)), 12, codes=[LENS, LENS, STRIP, LENS, LENS], emit=[0, 0, 0.6, 0.6, 0, 0], cap=(False, False))
    for k in range(6):
        t = 60 * k + 15
        isle = Geo.new_isle()
        _put(hull, [at(17.0, s * 47.6, t - 7), at(17.0, s * 47.6, t + 7), at(5.0, s * 45.7, t + 22)], (0.5, 0.5, 0.15), STRIP, isle, vec(0, -s, 0))


def buttress(turn, s, k):
    """Black glass from the foot of a spire over the shell to a prism, thin at the end."""
    path = [at(23, s * 56, turn - 50), at(47, s * 66.5, turn - 30), at(76, s * 55, turn - 11), at(96.5, s * 28, turn + 1)]
    bar(hull, path, [(3.4, 4.6), (2.6, 4.0), (2.0, 3.1), (1.1, 1.6)], rng, GLASS.but(edge=0.36), 5, (0, s, 0.02), turn=90)
    # Pinnacles on its back, all leaning the way it trails
    for i, (r, y, back, size) in enumerate(((47, 66.5, 30, 17), (76, 55, 11, 13))):
        foot = at(r, s * (y - 1), turn - back)
        tip = at(r + 5, s * (y + size), turn - back + 420 / r)
        grown(hull, foot, tip, 0.17 * size + 0.5, rng, STONE.but(edge=0.24, depth=1, veils=1, least=0.02), 5, point=0.5)
    # Claws around the end of the prism: they stay when it is gone
    for j in range(2):
        a = math.pi * j + k
        foot = at(96.5, s * 28, turn + 1)
        side = vec(math.cos(a), 0, math.sin(a))
        grown(hull, foot + side * 0.8, foot + side * 5.2 - vec(0, s * 8.5, 0), 1.35, rng, GLASS.but(edge=0.16, rim=0.5, plain=1.0, veils=0), 4, point=0.7, taper=0.9)


def waist(index, turn):
    """Prism that hangs between two buttresses, leaning the way the wheel trails."""
    name = f"prism_{index + 1}"
    geo = model.part(name)
    middle = at(98, 0, turn)
    back = at(1, 0, turn + 90)
    axis = unit(vec(0, 1, 0) + back * 0.26)
    stone = bipyramid(middle, axis, 25.5, 12.5, rng, 6, girdle=0.40, jitter=0.12, twist=16)
    gem(geo, stone, rng, STONE.but(edge=0.4, high=1.0, gamma=2.2, second=0.42, inner=(middle, 5.0, 0.9)))
    for j in range(3):  # splinters that grow out of its girdle
        a = 120 * j + 30
        d = unit(vec(math.cos(math.radians(a)), rng.uniform(-0.5, 0.5), math.sin(math.radians(a))) + back * 0.5)
        grown(geo, middle + d * 7, middle + d * float(rng.uniform(16, 20)), 2.8, rng, STONE.but(edge=0.2, depth=1, veils=1), 5, point=0.6)
    model.pivot(name, middle)
    model.point(f"muzzle_{name}", at(123, 0, turn), at(1, 0, turn))
    model.point(f"smoke_{name}", middle + vec(0, 6, 0), (0, 1, 0))


for i in range(PETALS):
    petal(i)
heart()
for side in (1, -1):
    spire(side)
for i, angle in enumerate((0, 90, 180, 270)):  # prism_2 stands at +z
    waist(i, angle)
    for side in (1, -1):
        buttress(angle, side, i)
model.point("light_core", (0, 0, 0), (0, 1, 0), 260)
model.point("smoke_core", (0, 20, 0), (0, 1, 0))
model.point("smoke_hull_1", (0, 70, 12), (0, 1, 0.4))
model.point("smoke_hull_2", (0, -70, -12), (0, -1, -0.4))
for part, content in model.parts.items():
    print(f"    {part:<12}{content.triangles():>7}")
model.finish(ao_distance=14, ao_samples=48, spill=0.010)
