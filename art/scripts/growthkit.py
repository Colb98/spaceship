"""The living things of Verdant Maw for the pictures. The game draws them by code
(`src/game/LivingViews.ts`), so there are no models of them; these follow the same measures.

All of them are built in game space around their own origin and put into a `Picture`.
What glows amber is worth a shot, what glows green is harmless.
"""

import math

import numpy as np
from picturekit import ball_points, curve, fbm, flesh_material, fresh, tube, unit

AMBER = (1.0, 0.40, 0.05)
GREEN = (0.20, 1.0, 0.26)


def heart_material(name="amber heart", colour=AMBER, power=5.0, scale=3.0):
    """Living plasma behind a dark net of veins."""

    def build(t):
        at = t.node("ShaderNodeTexCoord", "Object")
        warp = t.plus(at, t.times(t.noise(at, 1.2 * scale, 4.0, out=1), 0.35 / scale * 3))
        net = t.node("ShaderNodeTexVoronoi", "Distance", {"Vector": warp, "Scale": 1.5 * scale}, feature="DISTANCE_TO_EDGE")
        facing = 1.0 - t.node("ShaderNodeLayerWeight", "Facing", {"Blend": 0.45})
        fire = t.smooth(0.03, 0.22, net) * (t.noise(at, 2.1 * scale, 6.0) * 1.4) * (facing * 0.8 + 0.25)
        light = t.times(t.mix(colour, tuple(min(1.0, c * 1.4 + 0.25) for c in colour), fire * 0.8), fire * power)
        return t.surface((0.09, 0.03, 0.02), 0.0, 0.3, t.bump(net, 0.6, 0.1), coat=0.8, glow=light)

    return fresh(name, build)


def hide(name="hide", scale=0.05, power=1.0, **more):
    """The brown and green hide that everything here shares."""
    return flesh_material(name, scale=scale, power=power, **{"base": (0.23, 0.095, 0.070), "tint": (0.085, 0.125, 0.045), "glow": GREEN, **more})


def lathe(profile, sides=160, rough=0.0, seed=0, ribs=0.0):
    """A body of revolution about z from points (z, r), roughened along its normals."""
    line = curve([(z, r, 0) for z, r in profile], 200)[:, :2]
    ahead = np.gradient(line, axis=0)
    ahead /= np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9)
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    ring = np.stack([np.cos(a), np.sin(a)], 1)
    points = np.concatenate([np.concatenate([ring * r, np.full((sides, 1), z)], 1) for z, r in line])
    normals = np.concatenate([np.concatenate([ring * dz, np.full((sides, 1), -dr)], 1) for dz, dr in ahead])
    if rough:
        size = np.max(line[:, 1])
        points = points + normals * (rough * size * (fbm(points / size * 1.7, 5, seed) + 0.5 * np.abs(fbm(points / size * 4.1, 4, seed + 7))))[:, None]
    if ribs:
        points = points + normals * (ribs * np.repeat(np.abs(np.sin(np.arange(len(line)) * 0.42)) ** 0.7, sides))[:, None]
    n = len(line)
    faces = np.array([[i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j] for i in range(n - 1) for j in range(sides)])
    return points, faces


def ball(pic, name, place, radius, material, level=5, rough=0.0, seed=0, turn=None):
    points, faces = ball_points(level)
    if rough:
        points = points * (1 + rough * fbm(points * 1.6 + seed, 4, seed))[:, None]
    return pic.add(name, points, faces, material, place, turn, radius)


def limb(pic, points, radii, material, place=(0, 0, 0), turn=None, scale=1.0, count=90, sides=40, rough=0.22, seed=0, squash=None, rings=0.0):
    line = curve(points, count)
    shares = np.linspace(0, 1, len(radii))
    width = np.interp(np.linspace(0, 1, count), shares, radii)
    p, f = tube(line, width, sides, rough, seed, rings, squash=squash)
    pic.add("limb", p, f, material, place, turn, scale)
    m = np.eye(3) if turn is None else turn
    return np.asarray(place) + (line * scale) @ np.asarray(m).T, width * scale


def spore_nest(pic, place, turn=None, scale=1.0, openness=0.75, seed=0):
    """Seven thick petals around an amber heart, on a root."""
    turn = np.eye(3) if turn is None else turn
    skin = hide("nest hide", 0.055, 1.5)
    ball(pic, "heart", np.asarray(place) + turn @ np.array((0, 6, 0)) * scale, 21 * scale, heart_material("nest heart", power=7.0), rough=0.06)
    ball(pic, "cup", np.asarray(place) + turn @ np.array((0, -18, 0)) * scale, 27 * scale, skin, rough=0.25, seed=seed)
    rng = np.random.default_rng(seed)
    for i in range(7):
        a = i / 7 * 2 * math.pi + rng.uniform(-0.1, 0.1)
        out = np.array((math.cos(a), 0, math.sin(a)))
        up = np.array((0, 1, 0))
        k = openness * rng.uniform(0.85, 1.12)
        path = [out * 10 - up * 22, out * (26 + 12 * k) - up * 12, out * (40 + 26 * k) + up * (12 - 4 * k), out * (38 + 40 * k) + up * (40 - 8 * k), out * (18 + 56 * k) + up * (64 - 2 * k), out * (2 + 58 * k) + up * (74 + 8 * k)]
        limb(pic, path, (10, 19, 23, 19, 10, 2.0), skin, place, turn, scale, 70, 40, 0.20, seed + i, squash=0.36)
        # A seam of light along the inside of each petal.
        inner = curve([p - out * 6 + up * 2 for p in path[1:]], 30) * scale @ turn.T + place
        pic.ribbon(inner, 1.0 * scale, np.array(AMBER) * 0.9, sharp=3, fade=np.linspace(1.4, 0.0, 30))
    for i in range(9):
        a = i / 9 * 2 * math.pi + rng.uniform(-0.3, 0.3)
        out = np.array((math.cos(a), 0, math.sin(a)))
        limb(pic, [out * 6 - (0, 24, 0), out * 14 - (0, 44, 0), out * rng.uniform(16, 36) - (0, 66, 0), out * rng.uniform(20, 60) - (0, rng.uniform(80, 112), 0)], (9, 6, 3.6, 0.7), skin, place, turn, scale, 50, 22, 0.25, seed + 20 + i)
    return np.asarray(place) + turn @ np.array((0, 6, 0)) * scale


def _wing(root, along, chord, length, width, sweep=0.5, droop=0.2, curl=0.25, thick=4.0, steps=(60, 36)):
    """A soft fin: a leaf-shaped sheet with a body, bent like something that swims."""
    n, m = steps
    up = np.cross(along, chord)
    rows = []
    for s in np.linspace(0, 1, n):
        wide = width * (1 - s) ** 0.55 * (0.55 + 0.45 * math.cos(s * 1.4)) + 0.4
        middle = root + along * length * s + chord * (-sweep * length * s**1.7) + up * (-droop * length * s**2 + curl * length * max(s - 0.6, 0) ** 2 * 3)
        body = thick * (1 - s) ** 0.8 + 0.25
        a = np.linspace(0, 2 * np.pi, m, endpoint=False)
        wave = 0.06 * wide * np.sin(np.cos(a) * 4 + s * 9)
        rows.append(middle + np.cos(a)[:, None] * chord * wide / 2 + (np.sin(a) * body * (0.35 + 0.65 * (1 + np.cos(a)) / 2) + wave)[:, None] * up)
    points = np.concatenate(rows)
    faces = np.array([[i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j] for i in range(n - 1) for j in range(m)])
    return points, faces


def grazer(pic, place, turn, scale=1.0, seed=0, glow=1.0):
    """A whale of the gas, more than three hundred metres long: head towards +z."""
    skin = hide("grazer hide", 0.030, 0.55 * glow, base=(0.26, 0.23, 0.17), tint=(0.075, 0.17, 0.12), vein=0.35, wet=0.5)
    fin = hide("grazer fin", 0.045, 0.9 * glow, base=(0.27, 0.15, 0.17), tint=(0.09, 0.20, 0.14), vein=0.9, sss=0.5)
    z = np.linspace(-165, 128, 220)
    x = (z + 165) / 293
    r = 37 * np.clip(np.sin(np.pi * np.clip(x, 0, 1) ** 1.35), 0, 1) ** 0.62 * (0.62 + 0.38 * x) + 3
    r[-1] = 1
    path = np.stack([6 * np.sin(z / 70), 9 * np.sin(z / 95 + 0.6), z], 1)
    p, f = tube(path, r, 120, 0.05, seed, 0.018, squash=1.18)
    # A long mouth with folds under the chin.
    low = np.clip((-p[:, 1] - 6) / 22, 0, 1) * np.clip((p[:, 2] - 10) / 60, 0, 1)
    p[:, 1] += low * 1.6 * np.sin(p[:, 0] * 0.9)
    pic.add("grazer", p, f, skin, place, turn, scale)

    def spot(q):
        return np.asarray(place) + turn @ (np.asarray(q, float) * scale)

    for side in (-1, 1):
        q, g = _wing(np.array((side * 26, -8, 38.0)), unit((side, -0.12, -0.12)), np.array((0, 0, 1.0)), 104, 78, 0.55, 0.20, 0.30, 7)
        pic.add("fin", q, g, fin, place, turn, scale)
        q, g = _wing(np.array((side * 3, 2, -158.0)), unit((side, 0.05, -0.45)), np.array((0, 0, 1.0)), 62, 44, 0.45, -0.10, 0.2, 4)
        pic.add("fluke", q, g, fin, place, turn, scale)
        for i in range(17):
            k = i / 16
            at_z = -118 + 205 * k
            here = np.interp(at_z, z, r)
            a = 0.12 + 0.22 * math.sin(k * 5)
            q = np.array((np.interp(at_z, z, path[:, 0]) + side * here * math.cos(a) * 1.0, np.interp(at_z, z, path[:, 1]) + here * math.sin(a) * 1.18, at_z))
            pic.dot(spot(q), (4.4 + 1.5 * math.sin(i * 2.1)) * scale, np.array(GREEN) * 0.9 * glow)
            pic.dot(spot(q), 1.5 * scale, np.array((0.5, 1.0, 0.45)) * 7 * glow)
        pic.dot(spot((side * 24, 10, 98)), 7 * scale, np.array(GREEN) * 1.8 * glow)
        pic.dot(spot((side * 24, 10, 98)), 2.4 * scale, np.array((0.6, 1.0, 0.5)) * 12 * glow)
        for i in range(5):
            root = np.array((side * (10 + i * 3), -12 - i * 2.5, 112 - i * 7))
            limb(pic, [root, root + (side * (12 + i * 3), -16, 16 - i * 6), root + (side * (20 + i * 7), -34 - i * 3, 2 - i * 12), root + (side * (18 + i * 9), -56 - i * 4, -26 - i * 14)], (1.5, 1.1, 0.7, 0.2), fin, place, turn, scale, 40, 10, 0.0)
    for i in range(9):
        k = i / 8
        at_z = 74 - 190 * k
        top = np.interp(at_z, z, path[:, 1]) + np.interp(at_z, z, r) * 1.12
        height = 30 * math.sin(math.pi * (0.22 + 0.72 * k))
        q, g = _wing(np.array((np.interp(at_z, z, path[:, 0]), top, at_z)), unit((0.05, 1, -0.55)), np.array((0, 0.35, 1.0)), height, 25, 0.35, 0.0, 0.2, 2.2, (24, 20))
        pic.add("crest", q, g, fin, place, turn, scale)
    return spot


def blister(pic, place, way, radius, seed=0, power=1.0):
    """A growth on a hull: a swollen sac with roots that creep over the plates."""
    skin = hide("blister hide", 0.22, 1.0, base=(0.13, 0.055, 0.050))
    sac = heart_material("spore sac", GREEN, 2.6 * power, 1.6)
    way = unit(way)
    side = unit(np.cross(way, (0.3, 1, 0.2)))
    up = np.cross(way, side)
    rng = np.random.default_rng(seed)
    ball(pic, "sac", np.asarray(place) + way * radius * 0.35, radius, sac if seed % 2 else skin, 4, 0.35, seed)
    for i in range(3):
        a = rng.uniform(0, 6.28)
        ball(pic, "sac", np.asarray(place) + (side * math.cos(a) + up * math.sin(a)) * radius * rng.uniform(0.7, 1.1), radius * rng.uniform(0.3, 0.55), skin if seed % 2 else sac, 4, 0.3, seed + i)
    for i in range(8):
        a = i / 8 * 6.28 + rng.uniform(-0.3, 0.3)
        out = side * math.cos(a) + up * math.sin(a)
        far = radius * rng.uniform(1.8, 3.6)
        limb(pic, [place + way * radius * 0.2, place + out * radius * 0.9 + way * radius * 0.25, place + out * far * 0.7 + way * radius * 0.05 + np.cross(way, out) * radius * rng.uniform(-0.8, 0.8), place + out * far - way * radius * 0.2],
             (radius * 0.34, radius * 0.24, radius * 0.13, radius * 0.03), skin, count=30, sides=12, rough=0.25, seed=seed + i)  # fmt: skip


def mycelion(pic, place, turn, scale=1.0, seed=3, open_=0.8, arms=True, glow=1.0):
    """A hollow bulb with a mouth towards +z, amber nodes on its skin, and an arm beside each node."""
    place = np.asarray(place, float)
    skin = hide("mycelion hide", 0.020, 1.6 * glow, vein=1.5, base=(0.36, 0.125, 0.075), tint=(0.060, 0.080, 0.032))
    inner = flesh_material("gullet", (0.24, 0.035, 0.045), (0.16, 0.02, 0.05), (1.0, 0.30, 0.06), 0.8 * glow, 0.030, 0.8, 0.9, 0.4)
    lip = 92 * open_
    outside = [(214, lip), (222, lip + 14), (205, lip + 38), (150, 158), (60, 192), (-60, 184), (-150, 128), (-205, 60), (-228, 4)]
    p, f = lathe(outside, 200, 0.16, seed, 2.0)
    pic.add("bulb", p, f, skin, place, turn, scale)
    p, f = lathe([(-120, 5), (-90, 78), (0, 122), (110, 104), (190, lip * 0.86), (214, lip)], 160, 0.09, seed + 5, 3.0)
    pic.add("gullet", p, f, inner, place, turn, scale)

    def spot(q):
        return place + turn @ (np.asarray(q, float) * scale)

    ball(pic, "heart", spot((0, 40, 10)), 34 * scale, heart_material("mycelion heart", power=6.0 * glow), rough=0.1)
    rng = np.random.default_rng(seed)
    for i in range(14):
        a = i / 14 * 2 * math.pi + rng.uniform(-0.08, 0.08)
        out = np.array((math.cos(a), math.sin(a), 0))
        ahead = np.array((0, 0, 1.0))
        long = rng.uniform(0.75, 1.15)
        limb(pic, [out * (lip + 16) + ahead * 196, out * (lip + 34) + ahead * 236, out * (lip + 22) + ahead * (236 + 46 * long), out * (lip - 14) + ahead * (236 + 78 * long), out * (lip - 52 * long) + ahead * (236 + 74 * long)],
             (17, 14, 10, 6, 0.8), skin, place, turn, scale, 50, 22, 0.18, seed + i, rings=0.06)  # fmt: skip
    nodes = []
    for i in range(6):
        a = i / 6 * 2 * math.pi + 0.35
        out = np.array((math.cos(a), math.sin(a), 0))
        z = 70 if i % 2 else -46
        root = out * (190 if i % 2 else 186) + (0, 0, z)
        nodes.append(spot(root + out * 7))
        ball(pic, "node", spot(root + out * 7), 21 * scale, heart_material("node", power=7.0 * glow), rough=0.1, seed=i)
        ball(pic, "collar", spot(root - out * 6), 31 * scale, skin, rough=0.35, seed=i + 4)
        if not arms:
            continue
        side = np.cross((0, 0, 1.0), out)
        bend = rng.uniform(0.7, 1.2) * (1 if i % 2 else -1)
        path = [root - out * 16 + side * 28, root + out * 80 + side * 50 * bend + (0, 0, 20), root + out * 190 + side * 36 * bend + (0, 0, 80 + 40 * bend),
                root + out * 262 + side * -36 * bend + (0, 0, 172), root + out * 236 + side * -104 * bend + (0, 0, 258), root + out * 164 + side * -128 * bend + (0, 0, 306)]  # fmt: skip
        line, width = limb(pic, path, (42, 34, 26, 18, 10, 2), skin, place, turn, scale, 130, 48, 0.13, seed + 30 + i, rings=0.10)
        # Green light in the hollow side of each arm.
        pic.ribbon(line[8:-4] + (line[8:-4] - place) * -0.012, width[8:-4] * 0.16, np.array(GREEN) * 0.8 * glow, sharp=3, fade=0.4 + 0.6 * np.abs(np.sin(np.arange(len(line) - 12) * 0.35)))
    return nodes, spot


def gullet(pic, path, radius=34.0, seed=2, ribs=0.16, glow=1.0, count=420, sides=200):
    """A tunnel through something alive, seen from inside."""
    skin = flesh_material("tunnel", (0.20, 0.055, 0.045), (0.075, 0.085, 0.035), GREEN, 1.3 * glow, 0.070, 1.0, 0.95, 0.0)
    line = curve(path, count)
    widths = radius * (1 + 0.12 * np.sin(np.linspace(0, 19, count)))
    p, f = tube(line, widths, sides, 0.20, seed, -ribs, caps=False)
    pic.add("tunnel", p, f, skin)
    return line, widths


def valve(pic, place, way, radius, gap=0.35, count=9, seed=0):
    """A ring of muscle that closes a tunnel: thick leaves that leave a hole in the middle."""
    skin = flesh_material("valve", (0.26, 0.050, 0.050), (0.11, 0.035, 0.035), AMBER, 0.6, 0.085, 0.8, 1.0, 0.0)
    way = unit(way)
    side = unit(np.cross(way, (0.0, 1.0, 0.1)))
    up = np.cross(way, side)
    for i in range(count):
        a = i / count * 2 * math.pi
        out, turn = side * math.cos(a) + up * math.sin(a), up * math.cos(a) - side * math.sin(a)
        root = place + out * radius * 1.12
        limb(pic, [root, place + out * radius * 0.82 + way * radius * 0.10, place + out * radius * (0.45 + gap * 0.3) + turn * radius * 0.14 + way * radius * 0.05, place + out * radius * gap + turn * radius * 0.30],
             (radius * 0.44, radius * 0.40, radius * 0.27, radius * 0.05), skin, count=50, sides=30, rough=0.16, seed=seed + i, squash=0.55)  # fmt: skip
