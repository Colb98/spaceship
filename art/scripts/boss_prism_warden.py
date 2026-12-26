"""Builds the Prism Warden, the boss of chapter 5: a cut gem as large as a cathedral.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/boss_prism_warden.py

A round shell of six petals hides a living heart. A spire stands above it and one below, and
flying buttresses of black glass run from their feet to the four prisms around the waist. Zones
sit where src/gameplay/enemies/PrismWarden.ts has their volumes.

It turns about y, and which way tells the real one from its images. So nothing here is the same
when turned the other way: whatever lies farther out also lies farther round, like the blades of a
turbine that trail behind the wheel. In this file `turn` is the angle about y from +x towards +z.
The Warden spins against it (positive yaw), so blades trail towards larger angles.

The large stones are `jewel`s: clear in front, and what shines are the far facets, so that they glitter
when the camera moves. Black glass and dark shell hold them, as a jeweller would: rails between the
stones, claws over their corners, small brilliants in bezels, crusts of young crystals in the joints.

Parts that code moves: `door_1` to `door_6`, each about an upright hinge, all by the same yaw.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, core, shells, spike  # noqa: E402
from prismkit import (  # noqa: E402
    CLEAR, GROOVE, GROOVE_CODES, LYING_RIDGE, RIDGE, SHEEN, SQUARE, Solid, _put, bipyramid, chipped, cleavage, crust, flake, gem, inset, jewel, needles, obsidian, phantom, pointed, rail, scaled, shard,
)  # fmt: skip
from shipkit import ENGINE, HEART, HIDDEN, HORN, LENS, SINEW, STRIP, Curve, Geo, Model, lathe, look, matrix, unit, vec  # noqa: E402

model = Model("boss_prism_warden", fine=0.12)
rng = np.random.default_rng(278)
hull = model.part("hull")

STONE = CLEAR.but(edge=0.26, low=0.0, high=1.0, gamma=1.7, second=0.17, rim=1.0, veils=2, black=0.03, least=0.008)
SHELL_STONE = STONE.but(edge=0.24, high=0.92, gamma=1.55, second=0.15, rim=0.9, least=0.012)
SMALL = STONE.but(edge=0.12, depth=1, veils=1, least=0.03, plain=0.5)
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
    geo, clear = model.part(name), model.glass_part(name)
    start = FIRST + 60 * index

    def shell(across, up, depth=0.0):
        """`across` 0 at the hinge, 1 at the free edge; `up` the latitude in degrees."""
        r = 51.5 + 8.5 * across - depth
        a = math.radians(up)
        return at(r * math.cos(a), r * math.sin(a), start + 60 * across + up * 0.42)

    def line(points, depth, steps=8):
        """A path on the shell through (across, latitude) corners."""
        out = []
        for (a, b), (c, d) in zip(points, points[1:]):
            out += [shell(a + (c - a) * t, b + (d - b) * t, depth) for t in np.linspace(0, 1, steps + 1)[: steps if (c, d) != points[-1] else None]]
        return np.array(out)

    joints = []
    # Two columns of stones that wind from pole to pole. Only the seams along them let light out.
    for column, (left, right) in enumerate(((0.030, 0.462), (0.515, 0.912))):
        cuts = ([-61, -27, 14, 61], [-61, -12, 30, 61])[column]
        for low, high in zip(cuts, cuts[1:]):
            tilt = 5.0  # the joints between them run across at an angle
            foot, head = low + 0.8 * (low > -60), high - 0.8 * (high < 60)
            corners = [(left, foot - tilt * (low > -60)), (right, foot + tilt * (low > -60)), (right, head + tilt * (high < 60)), (left, head - tilt * (high < 60))]
            middle = np.mean(corners, 0)
            half = (low + high) / 2
            rim = [corners[0], (np.mean((left, right)), np.mean([corners[0][1], corners[1][1]])), corners[1], (right, half), corners[2], (np.mean((left, right)), np.mean([corners[2][1], corners[3][1]])), corners[3], (left, half)]
            points = [shell(a, b, 0.4) for a, b in rim]
            # Back: a pavilion with a keel. Front: two steps up to a table that rises towards the free edge.
            for share, depth in ((0.88, 2.6), (0.64, 5.4), (0.34, 7.1)):  # flat stones on a round shell: deep only in the middle
                points += [shell(*(middle + (np.array(p) - middle) * share), depth) for p in corners]
            for wide, tall, lift in (((0.72, 0.80), 0.86, (0.9, 2.5)), ((0.30, 0.50), 0.62, (1.6, 4.2))):
                for (a, b), east in zip(corners, (0, 1, 0, 1)):
                    p = middle + (np.array((a, b)) - middle) * (wide[east], tall)
                    points.append(shell(p[0], p[1], -lift[east]))
            out = unit(shell(middle[0], middle[1]))
            stone = chipped(Solid(points, 2.5), rng, 0.45, 0.5, 0.035, keep=lambda n, out=out: np.dot(n, out) < 0.1)
            jewel(geo, clear, stone, rng, SHELL_STONE, front=lambda n, out=out: np.dot(n, out) > -0.05, back=lambda n, out=out: np.dot(n, out) < 0.12, panes=0.20, finer=0.055)
            for j in range(2):
                p = middle + (np.array((rng.uniform(left, right), rng.uniform(low, high))) - middle) * 0.6
                spot = shell(p[0], p[1], float(rng.uniform(2.5, 4.5)))
                if j:
                    cleavage(geo, spot, unit(out * 0.6 + rng.normal(0, 0.6, 3)), float(rng.uniform(2.0, 3.4)), rng, 0.45)
                else:
                    needles(geo, spot, shell(p[0], p[1] + 5) - spot, 6.5, rng, 8)
            # Claws over its corners, and one in the middle of each long side
            for k, (a, b) in enumerate((*corners, (left, half), (right, half))):
                p = middle + (np.array((a, b)) - middle) * (1.045, 1.01)
                q = middle + (np.array((a, b)) - middle) * (0.86, 0.94)
                rise = 1.2 if a == left else 2.6
                spike(geo, shell(p[0], p[1], 1.6), shell(q[0], q[1], -rise), 0.70, LENS, 6, bend=out * 0.75)
            if low > -60:
                joints.append(((left, right), low, tilt))
    # Rails between them, and across at every joint, with the light of the heart on both sides
    latitudes = np.linspace(-60, 60, 19)

    def seam(points, light):
        isle = Geo.new_isle()
        for (a, b), (c, d) in zip(points, points[1:]):
            _put(geo, [a, b, d, c], light, STRIP, isle, a)

    for across, wide in ((0.013, 0.42), (0.4885, 0.50), (0.928, 0.42)):
        path = np.array([shell(across, b, 0.2) for b in latitudes])
        rail(geo, path, scaled(RIDGE, wide, 1.3), unit(path), LENS, LYING_RIDGE, emit=0.05)
        seam([(shell(across - 0.016, b, 4.0), shell(across + 0.016, b, 4.0)) for b in latitudes], 0.4)
    for (left, right), low, tilt in joints:
        ends = (left - 0.01, low - tilt), (right + 0.01, low + tilt)
        path = line(ends, 0.3, 6)
        rail(geo, path, scaled(RIDGE, 0.42, 1.2), unit(path), LENS, LYING_RIDGE, emit=0.05)
        seam([(shell(a, b - 1.0, 3.0), shell(a, b + 1.0, 3.0)) for a, b in np.linspace(*ends, 7)], 0.3)
        m = shell(left - 0.012, low - tilt, -0.35)
        inset(geo, look(m, m, (0.1, 1, 0.1)), 0.95, rng, STONE.but(second=0.0), light=1.2)
        for share in (0.28, 0.74):  # young crystals have grown over the joint
            foot = shell(left + (right - left) * share, low - tilt + 2 * tilt * share, 0.6)
            crust(geo, foot, foot, 0.9, 2.9, 0.50, 7, rng, STONE, lean=0.9, along=unit(path[-1] - path[0]) * 1.6)

    # Behind the stones: a plate of black glass. Its inner side is a coffered hall of golden mirrors.
    nu, nv = 7, 15
    for depth, inside in ((8.6, False), (11.0, True)):
        isle = Geo.new_isle()
        grid = [[shell(u, v, depth) for u in np.linspace(0.0, 0.97, nu)] for v in np.linspace(-60, 60, nv)]
        for j in range(nv - 1):
            for i in range(nu - 1):
                quad = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
                out = sum(quad) / 4
                if not inside:
                    _put(geo, quad[:3], 0, LENS, isle, out)
                    _put(geo, [quad[0], quad[2], quad[3]], 0, LENS, isle, out)
                    continue
                level = math.cos(math.radians(-60 + 120 * (j + 0.5) / (nv - 1))) ** 1.5
                # A cut coffer: four sloping mirrors around a small bright one, which leans its own way
                small = [out + (q - out) * 0.42 + unit(out) * float(rng.uniform(0.5, 1.5)) for q in quad]
                for t in range(4):
                    k = float(rng.choice([0.0, 0.10, 0.22, 0.42], p=[0.35, 0.3, 0.2, 0.15])) * level
                    f = (t + 1) % 4
                    knee = (quad[t] + quad[f]) / 2 * 0.55 + (small[t] + small[f]) / 2 * 0.45
                    for tri, e in (((quad[t], quad[f], knee), (0.2, 0.3, 0.9)), ((quad[t], knee, small[t]), (0.3, 1.0, 0.6)), ((knee, quad[f], small[f]), (0.8, 0.2, 0.5)), ((knee, small[f], small[t]), (1.0, 0.4, 0.3))):
                        e = np.array(e) * k * float(rng.uniform(0.5, 1.4))
                        _put(geo, tri, e, STRIP if e.max() > 0.02 else LENS, isle, -out)
                k = float(rng.choice([0.05, 0.3, 0.6], p=[0.4, 0.4, 0.2])) * level
                _put(geo, small, (k, k * 0.4, k * 0.2, k * 0.7), STRIP, isle, -out)
    for u in np.linspace(0.0, 0.97, 4):
        path = np.array([shell(u, b, 11.1) for b in latitudes])
        rail(geo, path, scaled(RIDGE, 0.55, 1.0), -unit(path), LENS, (HIDDEN, LENS, LENS, LENS, LENS))
    for v in np.linspace(-60, 60, 8):
        path = line([(0.0, v), (0.97, v)], 11.0, 8)
        rail(geo, path, scaled(RIDGE, 0.40, 0.8), -unit(path), LENS, (HIDDEN, LENS, LENS, LENS, LENS))
    # Rims of the plate, so that it is solid when it swings out
    for u, s in ((0.0, -1), (0.97, 1)):
        isle = Geo.new_isle()
        for v0, v1 in zip(np.linspace(-60, 60, 13), np.linspace(-60, 60, 13)[1:]):
            _put(geo, [shell(u, v0, 11), shell(u, v0), shell(u, v1), shell(u, v1, 11)], 0, LENS, isle, (shell(1, v0) - shell(0, v0)) * s)
        for depth in (3.0, 7.5):
            path = np.array([shell(u, b, depth) for b in latitudes])
            rail(geo, path, scaled(SQUARE, 0.34, 0.34), unit(path), LENS, SHEEN, emit=0.05)
    for v in (-60.5, 60.5):
        isle = Geo.new_isle()
        for u0, u1 in zip(np.linspace(0, 0.97, 7), np.linspace(0, 0.97, 7)[1:]):
            _put(geo, [shell(u0, v, 11), shell(u0, v, 0.5), shell(u1, v, 0.5), shell(u1, v, 11)], 0, LENS, isle, vec(0, v, 0))
        path = line([(0.0, v), (0.93, v)], 0.6, 10)
        rail(geo, path, scaled(RIDGE, 0.55, 1.2), unit(path), LENS, LYING_RIDGE, emit=0.05)
    ratchet(geo, shell)
    model.pivot(name, at(HINGE, 0, start))


def ratchet(geo, shell):
    """Free edge of a petal: a blade of black glass from pole to pole, knapped like flint, with a line of
    light and a row of brilliants along its back."""
    count = 36
    places = np.linspace(-61, 61, count + 1)
    proud = lambda b: 1.4 + 3.1 * max(0.0, math.cos(math.radians(b * 1.42))) ** 0.7  # noqa: E731
    rows = []
    for k, b in enumerate(places):
        tooth = (0.0, 0.012, 0.004)[k % 3] + float(rng.uniform(-0.002, 0.002))
        p = proud(b)
        rows.append([shell(0.935, b, 6), shell(0.932, b, 0.2), shell(0.960, b, -p * 0.72), shell(1.012, b + float(rng.uniform(-0.5, 0.5)), -p * (0.98 + tooth * 9)), shell(1.036 + tooth, b, -p * 0.42),
                     shell(1.006, b, 3.0), shell(0.998, b, 6)])  # fmt: skip
    isle = Geo.new_isle()
    for a, b in zip(rows, rows[1:]):
        middle = np.mean([*a, *b], 0)
        for i in range(len(a)):
            j = (i + 1) % len(a)
            quad = [a[i], a[j], b[j], b[i]]
            out = np.mean(quad, 0) - middle
            # Each side breaks along one of its diagonals, which gives the facets of flint.
            cut = ((0, 1, 2), (0, 2, 3)) if rng.random() < 0.5 else ((0, 1, 3), (1, 2, 3))
            for tri in cut:
                _put(geo, [quad[t] for t in tri], *flake(rng, 3), isle, out)
    for ring, s in ((rows[0], -1), (rows[-1], 1)):
        _put(geo, ring, 0, LENS, isle, vec(0, s, 0))
    for corner, k, w in ((3, 0.7, 0.15), (4, 0.8, 0.12), (2, 0.25, 0.08)):  # its edges are ground and catch the light
        path = np.array([r[corner] for r in rows])
        shine = k * rng.uniform(0.1, 1.0, len(path)) ** 2
        rail(geo, path, scaled(SQUARE, w, w), unit(path), ENGINE, (HIDDEN, ENGINE, ENGINE, HIDDEN), emit=shine)
    for b in np.linspace(-46, 46, 9):
        p, q = shell(0.984, b, -proud(b) * 0.84), shell(0.984, b + 1, -proud(b + 1) * 0.84)
        ahead = shell(1.010, b, -proud(b)) - shell(0.960, b, -proud(b) * 0.72)
        out = np.cross(ahead, q - p)
        out = out if np.dot(out, p) > 0 else -out
        inset(geo, look(p - unit(out) * 0.1, out, q - p), 0.80, rng, STONE.but(second=0.0 if abs(b) > 1 else 1.0), prongs=3, light=1.1)


# --- heart ------------------------------------------------------------------------------------


def swell(d):
    """Radius of the plasma in a direction: large lumps, and folds between them."""
    big = 1 + 0.10 * math.sin(3 * d[0] + 2.2 * d[1] + 0.6) + 0.09 * math.sin(4.2 * d[2] - 2 * d[1]) + 0.05 * math.sin(7 * d[1] + 3 * d[2])
    fold = abs(math.sin(5.1 * d[0] + 3.3 * d[2] + 2.0 * math.sin(4 * d[1]))) ** 0.6 + abs(math.sin(6.3 * d[1] - 4.2 * d[0] + 1.7 * math.sin(5 * d[2]))) ** 0.6
    return 26.0 * big * (0.955 + 0.030 * fold)


def ball(a, t, out=0.0):
    """Point over the plasma: `a` the angle from the upper pole, `t` around it, in radians."""
    d = vec(math.sin(a) * math.cos(t), math.cos(a), math.sin(a) * math.sin(t))
    return d * (swell(d) + out) * vec(1.04, 0.98, 0.94)


def heart():
    """Plasma in a cage of horn and sinew: warm, lopsided and alive in all that cold geometry."""
    geo = model.part("core")
    around, along = 64, 40
    isle = Geo.new_isle()
    rings = [[geo.vert(ball(math.pi * j / along, 2 * math.pi * i / around), 0, 1) for i in range(around)] for j in range(along + 1)]
    for p, q in zip(rings, rings[1:]):
        geo.strip(p, q, HEART, isle)
    # Ribs of horn wind around it from pole to pole
    for k in range(5):
        t0 = 72 * k + 10 * math.sin(k * 2.1)
        turn = lambda a, t0=t0, k=k: t0 + (a - 90) * 0.62 + 6 * math.sin(a * 0.05 + k)  # noqa: E731
        place = lambda a, r, turn=turn: at(r * math.sin(math.radians(a)), r * math.cos(math.radians(a)), turn(a))  # noqa: E731
        path = [place(a, 31.5) for a in np.linspace(12, 168, 13)]
        size = [0.7, 1.1, 1.4, 1.65, 1.85, 1.95, 1.8, 1.95, 1.85, 1.65, 1.4, 1.1, 0.7]
        limb = Sweep([(p, s, s * 0.8) for p, s in zip(path, size)], up=(0.31, 0.2, 0.93), keel=1.1)
        shells(geo, limb, np.linspace(0, 1, 10), count=12, flare=0.16, rng=rng, code=HORN)
        # Thorns on its back, and tendons that hold the fire
        for a in np.linspace(26, 154, 8) + rng.uniform(-4, 4, 8):
            r = 1.3 + 0.6 * math.sin(math.radians(a))
            spike(geo, place(a, 31.5), place(a + 5, 33.2 + r * 1.7), r * 0.42, HORN, 6, bend=unit(place(a - 4, 33)) * 0.5)
        for a in np.linspace(24, 156, 9) + rng.uniform(-5, 5, 9):
            s = float(rng.choice([-1, 1]))
            root = place(a, 30.8)
            foot = math.radians(a + float(rng.uniform(-7, 7)))
            end = ball(foot, math.radians(turn(a) + s * float(rng.uniform(6, 13))), -0.5)
            knee = (root + end) / 2 + unit(root) * 0.7
            core(geo, Sweep([(root, 0.95, 0.8), (knee, 0.50, 0.42), (end + unit(end) * 1.2, 0.44, 0.40), (end - unit(end) * 0.8, 0.26, 0.24)], up=(0.2, 0.9, 0.3), keel=1.0), 8, 8, 1.0, SINEW)
    # Vessels that spread over the fire and divide
    for k in range(11):
        t0, y = float(rng.uniform(0, 6.28)), float(rng.uniform(0.5, 2.6))
        way, thick = float(rng.uniform(-0.5, 0.5)), float(rng.uniform(0.55, 0.95))
        vessel(geo, y, t0, way, thick, 9, 2)
    # Splinters at the poles hold it in its place
    for s in (1, -1):
        for k in range(7):
            t = 360 * k / 7 + 20
            base, tip = at(15, s * 36, t - 20), at(6.5, s * (21.5 + 2.5 * (k % 2)), t + 12)
            stone = chipped(shard(base, tip, 2.6, rng, 6, point=0.6), rng, 0.5, 0.3, 0.03)
            gem(geo, stone, rng, SMALL.but(edge=0.10))
    model.pivot("core", (0, 0, 0))


def vessel(geo, a, t, way, thick, steps, forks):
    """One vessel over the plasma, by angles; it wanders, thins out and gives off branches."""
    path = []
    for i in range(steps):
        path.append(ball(a, t, 0.3 + thick * 0.3))
        way += float(rng.normal(0, 0.28))
        a = float(np.clip(a + 0.13 * math.sin(way), 0.35, 2.8))
        t += 0.15 * math.cos(way) / max(math.sin(a), 0.4)
        if forks and i in (3, 6):
            vessel(geo, a, t, way + float(rng.choice([-1, 1])) * 0.8, thick * (0.8 - 0.06 * i), steps - i, forks - 1)
    size = [thick * (1 - 0.75 * i / (steps - 1)) * (0.35 if i == 0 else 1.0) for i in range(steps)]
    core(geo, Sweep([(p, r, r * 0.8) for p, r in zip(path, size)], keel=1.0, up=(0.2, 0.9, 0.3)), 8, steps * 2, 1.0, SINEW)


# --- spires, collars and buttresses -------------------------------------------------------------


def rise(low, high):
    """Light that grows along the spire."""
    return lambda p: 0.40 + 0.80 * np.clip((np.abs(p[:, 1]) - low) / (high - low), 0, 1) ** 1.4


def spire(s):
    """A cathedral of parallel points around one tall stone, each lower than the last and wound on
    around it, and a crown of smaller ones that lean out and round."""
    axis = vec(0, s, 0)
    clear = model.glass_part("hull")
    tall = shard(axis * 50, at(1.5, s * 139, 60), 13.0, rng, 6, taper=0.60, point=0.30, foot=1.0, twist=20, turn=0)
    tall = chipped(tall, rng, 0.9, 0.9, 0.022)
    big = STONE.but(edge=0.28, least=0.004)
    jewel(hull, clear, tall, rng, big, panes=0.24, finer=0.02, fade=rise(50, 139))
    for share, sink in ((0.80, 7), (0.62, 14), (0.46, 20)):  # it stopped three times while it grew
        phantom(hull, tall, rng, big, share, axis * -sink * 0.4, 0.45)
    for _ in range(6):
        y = float(rng.uniform(62, 100))
        spot = at(rng.uniform(0, 3), s * y, rng.uniform(0, 360))
        cleavage(hull, spot, unit(axis * 0.5 + rng.normal(0, 0.5, 3)), float(rng.uniform(2.5, 4.0)) * (1.25 - y / 200), rng, 0.5)
        needles(hull, spot, axis, 14.0, rng, 8, spread=0.14)
    for k, (reach, r, size) in enumerate(((121, 7.5, 7.4), (110, 9.0, 6.8), (102, 10.0, 6.4), (92, 11.4, 6.0), (84, 13.0, 5.6))[: 4 if s < 0 else 5]):
        t = 74 * k + (0 if s > 0 else 40)
        stone = chipped(shard(at(r + 2.5, s * 50, t - 16), at(r - 3.0, s * reach, t + 14), size, rng, 6, taper=0.78, point=0.24, foot=1.0, twist=12), rng, 0.8, 0.8, 0.02)
        jewel(hull, clear, stone, rng, STONE.but(edge=0.20, least=0.010), panes=0.22, finer=0.07, fade=rise(50, reach))
        phantom(hull, stone, rng, STONE, 0.72, axis * -4, 0.4)
    for k in range(7):
        t = 360 * k / 7 + (0 if s > 0 else 25)
        reach = (40, 24, 33, 20, 43, 26, 30)[k] * (1.0 if s > 0 else 1.12)
        base, tip = at(12, s * 54, t), at(26 + reach * 0.16, s * (54 + reach), t + 30)
        way, long = unit(tip - base), float(np.linalg.norm(tip - base))
        stone = chipped(shard(base, tip, 6.2 if reach > 34 else 4.6, rng, 6, twist=14, point=0.42), rng, 0.8, 0.7, 0.025)
        jewel(hull, clear, stone, rng, STONE.but(edge=0.18, second=0.24, least=0.016), panes=0.25, finer=0.16, fade=lambda p, base=base, way=way, long=long: 0.35 + 0.8 * np.clip((p - base) @ way / long, 0, 1) ** 1.2)
    collar(s, axis)


def collar(s, axis):
    """Setting of a spire: overlapping blocks of black glass between moulded rings, a gallery of small
    arches, claws, and a crust of young crystals. Warm light under it."""
    ahead = look((0, 0, 0), axis, (0, 0, 1))
    for k in range(6):
        a, b = 60 * k, 60 * k + 66
        points = [at(r, s * y, t) for t, dr in ((a, -1.5), ((a + b) / 2, 1.0), (b, 1.8)) for r, y in ((15, 51.0), (15, 58.0), (26 + dr, 50.0), (28 + dr, 54.0), (23 + dr, 60.5))]
        obsidian(hull, chipped(Solid(points, 1.0), rng, 0.5, 0.4, 0.045), rng, edge=0.18, rim=0.8, finer=0.06)
        half = math.radians((a + b) / 2 + 2)
        out = vec(math.cos(half), s * 0.55, math.sin(half))
        inset(hull, look(at(26.6, s * 57.4, (a + b) / 2 + 2), out, (0, 1, 0)), 2.1, rng, STONE.but(second=0.5), prongs=6, light=1.1)
        for j in (-1, 1):
            t = (a + b) / 2 + 2 + j * 11
            out = vec(math.cos(math.radians(t)), s * 0.55, math.sin(math.radians(t)))
            inset(hull, look(at(26.7 + j * 0.3, s * 57.3, t), out, (0, 1, 0)), 0.95, rng, STONE.but(second=0.0), prongs=3)
        for j in range(4):  # claws that hold the foot of the stones
            t = a + 15 * j + 6
            spike(hull, at(23.5, s * 58.5, t), at(16.5, s * (66.5 + 2.5 * (j % 2)), t + 7), 0.80, LENS, 6, bend=at(2.6, 0, t) + axis * 1.2)
    lathe(hull, [(51.6, 25.0), (50.6, 26.6), (51.0, 27.6), (51.8, 27.9), (52.4, 27.3)], ahead, 48, LENS, cap=(False, False))
    lathe(hull, [(60.6, 20.6), (61.4, 21.6), (61.2, 23.4), (60.2, 24.0)], ahead, 48, LENS, cap=(False, False))
    crust(hull, axis * 60, axis, 18.5, 7.5, 1.45, 54, rng, STONE.but(second=0.22), lean=0.45)
    # Gallery: pointed arches side by side around the rim, with a thorn on each pier
    count = 24
    for k in range(count):
        t, step = 360 * k / count + 4, 360 / count
        foot, other = at(24.2, s * 60.4, t), at(24.2, s * 60.4, t + step)
        for arc in pointed(foot, other, axis + at(0.42, 0, t + step / 2), 4.4, 5):
            rail(hull, arc, scaled(SQUARE, 0.36, 0.40), at(1, 0, t + step / 2), LENS, SHEEN, emit=0.05)
        for arc in pointed(foot * 0.72 + other * 0.28 + axis * 0.6, foot * 0.28 + other * 0.72 + axis * 0.6, axis + at(0.42, 0, t + step / 2), 2.2, 4):
            rail(hull, arc, scaled(SQUARE, 0.18, 0.20), at(1, 0, t + step / 2), LENS, SHEEN, emit=0.05)
        spike(hull, foot - axis * 0.4, at(26.6, s * 66.6, t + 1), 0.50, LENS, 6, bend=(0, 0, 0))
    # Its underside: a rose window of dark glass around a ring of warm light
    lathe(hull, [(50.6, 25.6), (49.4, 23.0), (48.4, 21.0), (48.4, 19.4), (48.8, 18.6), (45.5, 0.0)], ahead, 48, codes=[LENS, LENS, STRIP, LENS, LENS], emit=[0, 0, 0.6, 0.6, 0, 0], cap=(False, False))
    for k in range(6):
        t = 60 * k + 15
        isle = Geo.new_isle()
        _put(hull, [at(17.0, s * 47.8, t - 7), at(17.0, s * 47.8, t + 7), at(5.0, s * 45.9, t + 22)], (0.5, 0.5, 0.15), STRIP, isle, vec(0, -s, 0))
        for j in range(4):
            u = t + 15 * j
            rail(hull, [at(18.4, s * 48.3, u), at(11.5, s * 47.2, u + 9), at(4.0, s * 45.8, u + 24)], scaled(SQUARE, 0.26, 0.5), axis, LENS, size=[1, 0.8, 0.5])
    for r, y in ((17.6, 48.3), (11.0, 47.1), (4.2, 45.9)):
        lathe(hull, [(y + 0.5, r - 0.5), (y - 0.35, r), (y + 0.5, r + 0.5)], ahead, 40, LENS, cap=(False, False))


def buttress(turn, s, k):
    """Black glass from the foot of a spire over the shell to a prism, thin at the end: straight members
    with a line of light in their backs, knots where they meet, a crest of arches on top."""
    path = [at(23, s * 56, turn - 50), at(47, s * 66.5, turn - 30), at(76, s * 55, turn - 11), at(96.5, s * 28, turn + 1)]
    sizes = [(2.6, 3.9), (2.1, 3.3), (1.6, 2.6), (0.9, 1.3)]
    crest = [(3.4, 6), (3.0, 6), (2.2, 6)]
    for i, (p, q) in enumerate(zip(path, path[1:])):
        d = unit(q - p)
        up = unit(vec(0, s, 0) - d * d[1] * s)
        side = np.cross(up, d)
        (w0, h0), (w1, h1) = sizes[i], sizes[i + 1]
        # Three hewn blocks in a row, each with six sides, and a band around every joint
        cuts = np.linspace(0.02, 0.98, 4)
        for t0, t1 in zip(cuts, cuts[1:]):
            points = []
            for t, k in ((t0, 0.86), (t0 + 0.03, 1.0), (t1 - 0.03, 1.0), (t1, 0.86)):
                w, h = w0 + (w1 - w0) * t, h0 + (h1 - h0) * t
                points += [p + (q - p) * t + side * x * w * k + up * y * h * k for x, y in ((0.55, -0.85), (1.0, 0.05), (0.42, 0.9), (-0.42, 0.9), (-1.0, 0.05), (-0.55, -0.85))]
            obsidian(hull, chipped(Solid(points, 7.0), rng, 0.2, 0.12, 0.03), rng, edge=0.11, rim=0.45, finer=0.12)
        for t in cuts[1:-1]:
            w, h = w0 + (w1 - w0) * t, h0 + (h1 - h0) * t
            lathe(hull, [(-0.62, 0.90), (-0.5, 1.12), (0.0, 1.2), (0.5, 1.12), (0.62, 0.90)], matrix(p + (q - p) * t, side, up, d), 6, LENS, cap=(False, False), squash=(w, h))
        ts = np.linspace(0.04, 0.96, 9)
        back = np.array([p + (q - p) * t + up * (h0 + (h1 - h0) * t) * 0.94 for t in ts])
        rail(hull, back, scaled(GROOVE, w0 * 0.24, 0.34), up, LENS, GROOVE_CODES, size=1 + (w1 / w0 - 1) * ts, emit=0.2 + 0.7 * rng.random(9) ** 2)
        # Crest: a band of tracery along the back, pointed arches under a thin rail
        tall, bays = crest[i]
        lift = lambda t, k=0.0, h0=h0, h1=h1: up * ((h0 + (h1 - h0) * t) * 0.9 + k * tall * (1 - 0.35 * t))  # noqa: B023, E731
        spots = np.linspace(0.08, 0.92, bays + 1)
        top = np.array([p + (q - p) * t + lift(t, 1.0) for t in spots])
        rail(hull, top, scaled(SQUARE, 0.30, 0.36), up, LENS, SHEEN, emit=0.05)
        for t0, t1 in zip(spots, spots[1:]):
            a, b = p + (q - p) * t0 + lift(t0), p + (q - p) * t1 + lift(t1)
            for arc in pointed(a, b, up, tall * (1 - 0.35 * t0) * 0.96, 4):
                rail(hull, arc, scaled(SQUARE, 0.24, 0.28), side, LENS, SHEEN, emit=0.05)
        for t in spots[1:-1]:
            foot = p + (q - p) * t + lift(t, 1.0)
            spike(hull, foot - up * tall, foot + up * tall * 0.7 - d * 0.7, 0.34, LENS, 6, bend=d * 0.2)
        for t, f in ((0.35, 1), (0.65, -1)):
            w = w0 + (w1 - w0) * t
            inset(hull, look(p + (q - p) * t + side * w * 0.93 * f, side * f, up), 0.7, rng, STONE.but(second=0.3), prongs=3)
    # Knots: a hewn block in two rings, a stone in it, and a pinnacle that leans the way the wheel trails
    for i, (r, y, back, size) in enumerate(((47, 66.5, 30, 17), (76, 55, 11, 13))):
        here, w = path[i + 1], sizes[i + 1][0]
        block = bipyramid(here, (0.1, s, 0.1), w * 2.5, w * 1.75, rng, 7, girdle=0.5, jitter=0.10, cap=0.18)
        obsidian(hull, chipped(block, rng, 0.4, 0.3, 0.04), rng, edge=0.14, rim=0.8, finer=0.10)
        out = unit(at(1, 0, turn - back) + vec(0, 0.15 * s, 0))
        for f in (1, -1):
            inset(hull, look(here + out * f * w * 1.62, out * f, (0, 1, 0)), w * 0.62, rng, STONE.but(second=0.6), prongs=5, light=1.2)
        foot, tip = at(r, s * (y + w * 1.6), turn - back), at(r + 5, s * (y + size), turn - back + 420 / r)
        stone = chipped(shard(foot, tip, 0.17 * size + 0.4, rng, 6, point=0.5), rng, 0.6, 0.5, 0.025)
        jewel(hull, model.glass_part("hull"), stone, rng, STONE.but(edge=0.14, least=0.03), panes=0.25, finer=0.30)
        for j in range(5):
            a = 2 * math.pi * j / 5
            d = vec(math.cos(a), 0, math.sin(a))
            spike(hull, foot + d * w * 1.15 - vec(0, s * 1.2, 0), foot + d * w * 0.95 + vec(0, s * size * 0.26, 0), 0.40, LENS, 6, bend=d * 0.8)
    # Claws around the end of the prism: they stay when it is gone
    foot = path[-1]
    down = vec(0, -s, 0)
    lathe(hull, [(-2.6, 0.9), (-1.6, 1.7), (-0.2, 1.9), (0.6, 2.3), (1.4, 2.1), (1.9, 1.3), (1.3, 0.0)], look(foot, down, (0, 0, 1)), 14, LENS, cap=(True, False))
    for j in range(4):
        a = math.pi / 2 * j + k
        d = vec(math.cos(a), 0, math.sin(a))
        reach = 8.6 if j % 2 == 0 else 6.2
        bow = Curve((0, 0.45, 0.75, 1), [foot + d * 1.2 + down * 0.4, foot + d * 4.6 + down * 1.6, foot + d * 6.0 + down * reach * 0.62, foot + d * 5.0 + down * reach])
        path = bow(np.linspace(0, 1, 10))
        rail(hull, path, scaled(SQUARE, 0.62, 0.85), d, LENS, SHEEN, size=np.linspace(1.15, 0.10, 10) ** 0.7, emit=0.05)


def waist(index, turn):
    """Prism that hangs between two buttresses, leaning the way the wheel trails: one clear stone with a
    burning seed in it, in a girdle of black claws."""
    name = f"prism_{index + 1}"
    geo, clear = model.part(name), model.glass_part(name)
    middle = at(98, 0, turn)
    back = at(1, 0, turn + 90)
    axis = unit(vec(0, 1, 0) + back * 0.26)
    stone = chipped(bipyramid(middle, axis, 25.5, 12.5, rng, 6, girdle=0.40, jitter=0.12, twist=16), rng, 0.95, 0.9, 0.035)
    cut = STONE.but(edge=0.26, high=1.0, gamma=1.5, second=0.36, least=0.006)
    jewel(geo, clear, stone, rng, cut, panes=0.24, finer=0.035)
    seed = chipped(bipyramid(middle, axis, 11.0, 3.6, rng, 6, girdle=0.35, jitter=0.2, twist=20), rng, 0.8, 0.6, 0.05)
    gem(geo, seed, rng, STONE.but(edge=0.10, low=0.12, high=1.0, gamma=1.3, second=0.1, rim=0.4, veils=1, least=0.006))
    for _ in range(4):
        cleavage(geo, middle + axis * float(rng.uniform(-14, 14)) + rng.normal(0, 3.0, 3), unit(axis * 0.4 + rng.normal(0, 0.6, 3)), float(rng.uniform(1.4, 3.0)), rng, 0.6)
    for k in (-1, 1):
        needles(geo, middle + axis * 12 * k, axis, 13.0, rng, 9, spread=0.3)
    for j in range(3):  # splinters that grow out of its girdle
        a = 120 * j + 30
        d = unit(vec(math.cos(math.radians(a)), rng.uniform(-0.5, 0.5), math.sin(math.radians(a))) + back * 0.5)
        long = float(rng.uniform(16, 20))
        gem(geo, chipped(shard(middle + d * 9, middle + d * long, 2.6, rng, 6, point=0.6), rng, 0.6, 0.4, 0.03), rng, SMALL)
        crust(geo, middle + d * 10.6, d, 2.2, 4.2, 0.75, 10, rng, STONE.but(second=0.3), lean=0.8)
    # Caps of black glass on both points, each with three leaves that follow the edges of the stone
    side = unit(np.cross(axis, back))
    other = np.cross(axis, side)
    for s in (1, -1):
        m = look(middle + axis * 25.5 * s, axis * s, tuple(side))
        lathe(geo, [(-4.6, 2.75), (-4.0, 3.05), (-3.3, 2.75), (-1.6, 1.75), (-0.8, 1.9), (-0.2, 1.5), (0.8, 0.5), (1.2, 0.0)], m, 12, LENS, cap=(False, False))
        for j in range(6):
            a = math.radians(60 * j + 12)
            d = side * math.cos(a) + other * math.sin(a)
            root, end = middle + axis * s * 22.2 + d * 2.6, middle + axis * s * (15.5 if j % 2 else 12.8) + d * (6.8 if j % 2 else 8.2)
            spike(geo, root, end, 0.50, LENS, 6, bend=d * 0.9 + axis * s * 0.4)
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
# In the gold of the strips the cold light of the crystals would gild everything they stand in.
model.finish(ao_distance=14, ao_samples=48, spill=0.010, spill_from=(STRIP, HEART))
