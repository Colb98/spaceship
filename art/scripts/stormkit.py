"""Copper, black iron and glazed insulators: building blocks of Tempest Crown, on top of shipkit.

These machines are electrical. Everything is either a conductor (bare copper, the primary paint),
a carrier (black iron, the secondary) or an insulator (black glaze, the lens surface), and light
only stands where a charge sits: in windings, gaps and points.
"""

import math

import finekit
import numpy as np
from forgekit import bent, stud
from shipkit import BARE, LENS, PRIMARY, RUBBER, SECONDARY, STRIP, Geo, box, lathe, look, move, rotate, unit, vec


def insulator(geo, m, z0, z1, radius, discs, sides=20, core=0.62, code=LENS, taper=1.0, lip=0.12):
    """Stack of glazed discs from z0 to z1: thin at the rim, each with a hollow under it."""
    step = (z1 - z0) / discs
    if finekit.on():
        shed = ((0.0, core), (0.10, core), (0.17, core * 0.4 + 0.6), (0.215, 0.965), (0.255, 1.0), (0.31, 0.99), (0.40, core * 0.35 + 0.65),
                (0.62, core + 0.12), (0.84, core + 0.02))
        points = [(z0 + step * (i + f), radius * k * (1 + (taper - 1) * (i + 0.5) / discs)) for i in range(discs) for f, k in shed]
        lathe(geo, [*points, (z1, radius * core * taper)], m, max(sides, 22), code, cap=(True, True), tone=0.4)
        return
    points, codes = [(z0, radius * core)], []
    for i in range(discs):
        k = 1 + (taper - 1) * (i + 0.5) / discs
        z = z0 + step * i
        points += [(z + step * 0.14, radius * core * k), (z + step * 0.20, radius * k), (z + step * (0.20 + lip), radius * k),
                (z + step * 0.72, radius * k * (core + 0.10)), (z + step, radius * k * core)]
        codes += [code, code, code, code, code]
    lathe(geo, points, m, sides, codes=codes, cap=(True, True))


def winding(geo, m, z0, z1, radius, turns, sides=24, code=PRIMARY, emit=0.0, top=None, bulge=0.8, tone=0.55):
    """Coil of thick wire around the z axis. With `emit` the code is a light, hottest outside."""
    pitch = (z1 - z0) / turns
    points, light = [], []
    wire = ((0.02, 0.0, 0.25), (0.25, 0.75, 0.8), (0.5, 1.0, 1.0), (0.75, 0.75, 0.8), (0.98, 0.0, 0.25))
    if finekit.on():
        wire = [(0.5 - 0.48 * math.cos(x), math.sin(x), 0.25 + 0.75 * math.sin(x)) for x in np.linspace(0, math.pi, 7)]
    for i in range(turns):
        r = radius if top is None else radius + (top - radius) * (i + 0.5) / turns
        for f, d, e in wire:
            points.append((z0 + pitch * (i + f), r + pitch * 0.5 * bulge * d))
            light.append(emit * e)
    lathe(geo, points, m, sides, code, emit=light, wear=[0.15] * len(points), cap=(True, True), tone=tone)


def torus(geo, m, z, radius, tube, sides=28, around=10, code=PRIMARY, tall=1.0, tone=0.5, wear=0.2, inner=None, emit=0.7):
    """Ring around the z axis; `inner` is the light on the side that faces the axis."""
    around = max(around, 12) if finekit.on() else around
    u = np.linspace(0, 2 * math.pi, around + 1) + math.pi / 2
    section = [(z + math.sin(x) * tube * tall, radius + math.cos(x) * tube) for x in u]
    codes, light = [code] * around, [0.0] * (around + 1)
    if inner is not None:
        for k in range(around):
            if math.cos((u[k] + u[k + 1]) / 2) < -0.6:
                codes[k] = inner
                light[k] = light[k + 1] = emit
    lathe(geo, section, m, sides, codes=codes, emit=light, wear=[wear] * (around + 1), cap=(False, False), tone=tone)


def hide(geo, at, us, vs, thick, code=SECONDARY, rim=PRIMARY, under=SECONDARY, edge=0.0, tone=0.5):
    """Thick curved plate over a grid. `at(u, v, depth)` gives a point `depth` below its surface.
    `edge` insets the top, so that the plate has a bevelled border in the code `rim`."""
    if finekit.on():
        _hide_fine(geo, at, np.array(us, float), np.array(vs, float), thick, code, rim, under, edge, tone)
        return
    isle = Geo.new_isle()
    nu, nv = len(us), len(vs)
    top = [[geo.vert(at(u, v, 0.0), 0.0) for u in us] for v in vs]
    low = [[geo.vert(at(u, v, thick), 0.0) for u in us] for v in vs]
    for j in range(nv - 1):
        for i in range(nu - 1):
            border = edge and (i in (0, nu - 2) or j in (0, nv - 2))
            geo.face((top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]), rim if border else code, isle, tone)
            geo.face((low[j][i], low[j][i + 1], low[j + 1][i + 1], low[j + 1][i]), under, isle, tone)
    ring = [(0, i) for i in range(nu)] + [(j, nu - 1) for j in range(1, nv)] + [(nv - 1, i) for i in range(nu - 2, -1, -1)] + [(j,
            0) for j in range(nv - 2, 0, -1)]
    for (j0, i0), (j1, i1) in zip(ring, ring[1:] + ring[:1]):
        geo.face((top[j0][i0], top[j1][i1], low[j1][i1], low[j0][i0]), rim, isle, tone)
    for j, i in ring:
        geo.wear[top[j][i]] = 0.8


def horn(geo, path, radii, code=PRIMARY, sides=8, tone=0.5, up=(0, 1, 0), flat=1.0, steps=3):
    """Tapering conductor along a smooth curve."""
    path = np.array(path, float)
    if finekit.on():
        big = max(radii) > finekit.shipkit.FINE * 7
        sides, steps = (max(sides, 12), steps * 3) if big else (max(sides, 8), steps * 2)
    count = len(path)
    fine = np.linspace(0, count - 1, (count - 1) * steps + 1)
    slope = np.gradient(path, axis=0)
    points, sizes = [], []
    for t in fine:
        i = min(int(t), count - 2)
        f = t - i
        points.append((2 * f**3 - 3 * f**2 + 1) * path[i] + (f**3 - 2 * f**2 + f) * slope[i] + (-2 * f**3 + 3 * f**2) * path[i + 1] + (f**3 - f**2) * slope[i + 1])
        sizes.append(radii[i] * (1 - f) + radii[i + 1] * f)
    if finekit.on() and big:  # rings of growth
        sizes = [size * (1.05 if k % 3 == 1 else 0.99) for k, size in enumerate(sizes)]
    isle = Geo.new_isle()
    rings = []
    a = np.arange(sides) * 2 * math.pi / sides
    for k, (p, r) in enumerate(zip(points, sizes)):
        d = unit(points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)])
        side = unit(np.cross(vec(*up), d))
        other = np.cross(d, side)
        rings.append(geo.verts(p + np.cos(a)[:, None] * side * r + np.sin(a)[:, None] * other * r * flat, 0.25))
    charts = finekit.wrap(geo, rings) if finekit.on() else None
    for k, (one, two) in enumerate(zip(rings, rings[1:])):
        geo.strip(one, two, code, isle, tone, uv=charts and (charts[k], charts[k + 1]))
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[-1], code, isle, tone)
    return points


def sleeve(geo, points, share, radius, width=1.4, code=SECONDARY, light=None, emit=0.7, sides=9):
    """Clamp around a conductor made by `horn`; with `light` a glowing gap in its middle."""
    k = int(share * (len(points) - 1))
    m = look(points[k], points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)], (0.1, 1, 0.2))
    r, w = radius, width / 2
    if finekit.on():
        _sleeve_fine(geo, m, r, w, code, light, emit)
        return
    if light is None:
        lathe(geo, [(-w, r * 0.9), (-w * 0.8, r * 1.35), (w * 0.8, r * 1.35), (w, r * 0.9)], m, sides, code, wear=[0, 1, 1, 0], cap=(False, False))
        return
    lathe(geo, [(-w, r * 0.9), (-w * 0.9, r * 1.4), (-w * 0.35, r * 1.4), (-w * 0.3, r * 1.12), (w * 0.3, r * 1.12), (w * 0.35, r * 1.4),
            (w * 0.9, r * 1.4), (w, r * 0.9)], m, sides, codes=[code, code, code, light, code, code, code],
          wear=[0, 1, 1, 0, 0, 1, 1, 0], emit=[0, 0, 0, emit, emit, 0, 0, 0], cap=(False, False))  # fmt: skip


def fin(geo, roots, tips, bows, rng, lights=None, ray=0.9, web=0.30, codes=(SECONDARY, PRIMARY), glow=0.6, steps=6, up=(0, 1, 0)):
    """Fin of a fish: copper rays from `roots` to `tips` with plates of black iron between them.
    `bows` bends each ray sideways in its middle. `lights` takes a line of light along the rays."""
    up = unit(vec(*up))
    if finekit.on():
        _fin_fine(geo, roots, tips, bows, rng, lights, ray, web, codes, glow, up)
        return
    curves = []
    for root, tip, bow in zip(roots, tips, bows):
        root, tip, bow = vec(*root), vec(*tip), vec(*bow)
        curves.append([root + (tip - root) * t + bow * 4 * t * (1 - t) for t in np.linspace(0, 1, steps)])
    for i, c in enumerate(curves):
        size = ray * (1.0 if i else 1.35)
        horn(geo, c, [size * (1 - 0.85 * t) for t in np.linspace(0, 1, steps)], codes[1], 6, 0.35 + 0.1 * (i % 3), up, 0.8, steps=1)
    for i, (one, two) in enumerate(zip(curves, curves[1:])):
        # The web ends earlier than the rays, in a hollow line, and sags a little between them.
        reach = float(rng.uniform(0.86, 0.94))

        def at(u, v, depth, one=np.array(one), two=np.array(two), reach=reach):
            t = v * (reach - 0.16 * math.sin(math.pi * u)) * (steps - 1)
            k = min(int(t), steps - 2)
            f = t - k
            p, q = one[k] * (1 - f) + one[k + 1] * f, two[k] * (1 - f) + two[k + 1] * f
            return p * (1 - u) + q * u + up * (web - depth)

        hide(geo, at, [0.0, 0.5, 1.0], np.linspace(0.0, 1, steps), web * 2, codes[0], codes[0], codes[0], tone=float(rng.uniform(0.3, 0.7)))
        if lights is not None:
            for s in (1, -1):
                isle = Geo.new_isle()
                rows = []
                for v in np.linspace(0.10, 0.92, 7):
                    w = 0.075 * math.sin(math.pi * (v - 0.04))
                    rows.append([lights.vert(at(0.5 + d * w, v, web * (1 - s) - s * 0.06), 0, e * glow * (0.4 + 0.6 * v)) for d,
                            e in ((-1, 0.4), (0, 1), (1, 0.4))])
                for a, b in zip(rows, rows[1:]):
                    for k in range(2):
                        q = (a[k], a[k + 1], b[k + 1], b[k])
                        c = np.cross(lights.v[q[1]] - lights.v[q[0]], lights.v[q[2]] - lights.v[q[0]])
                        if np.dot(c, up * s) > 0:  # game space is left-handed, see shipkit.decal
                            q = q[::-1]
                        lights.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


def spark(geo, m, radius, code, emit=1.0, sides=16):
    """Ball of light."""
    lathe(geo, [(radius * math.sin(x), radius * math.cos(x)) for x in np.linspace(-1.5, 1.5, 9)], m, sides, code, emit=[emit] * 9, cap=(True, True))


# --- for close views, see finekit -----------------------------------------------------------


def _hide_fine(geo, at, us, vs, thick, code, rim, under, edge, tone):
    """The plate with twice the grid and a round edge, which with `edge` is a broad band of `rim`."""
    halve = lambda x: np.sort(np.concatenate([x, (x[1:] + x[:-1]) / 2]))  # noqa: E731
    us, vs = halve(us), halve(vs)
    middle = (us[len(us) // 2], vs[len(vs) // 2])
    e = 1e-3
    du = np.linalg.norm(at(middle[0] + e, middle[1], 0) - at(middle[0] - e, middle[1], 0)) / (2 * e)
    dv = np.linalg.norm(at(middle[0], middle[1] + e, 0) - at(middle[0], middle[1] - e, 0)) / (2 * e)
    band = thick * (1.6 if edge else 0.7)
    isle, nu, nv = Geo.new_isle(), len(us), len(vs)
    around = [(0, i) for i in range(nu)] + [(j, nu - 1) for j in range(1, nv)] + [(nv - 1, i) for i in range(nu - 2, -1, -1)] + [(j,
            0) for j in range(nv - 2, 0, -1)]

    def grid(shrink, depth, wear):
        cu, cv = (us[0] + us[-1]) / 2, (vs[0] + vs[-1]) / 2
        ku, kv = 1 - 2 * shrink / (du * (us[-1] - us[0])), 1 - 2 * shrink / (dv * (vs[-1] - vs[0]))
        return cu + (us - cu) * max(ku, 0.5), cv + (vs - cv) * max(kv, 0.5), depth, wear

    def ring(shrink, depth, wear):
        u, v, depth, wear = grid(shrink, depth, wear)
        return [geo.vert(at(u[i], v[j], depth), wear) for j, i in around]

    u, v, *_ = grid(band + thick * 0.3, 0, 0)
    top = [[geo.vert(at(x, y, thick * 0.10 if edge else 0.0), 0.0) for x in u] for y in v]
    low = [[geo.vert(at(x, y, thick), 0.0) for x in us] for y in vs]
    rows = [[top[j][i] for j, i in around], ring(band, 0.0, 0.5), ring(thick * 0.3, 0.0, 0.7), ring(0, thick * 0.3, 0.9), ring(0, thick * 0.8, 0.5),
            [low[j][i] for j, i in around]]
    for a, b in zip(rows, rows[1:]):
        geo.strip(a, b, rim, isle, tone)
    for j in range(nv - 1):
        for i in range(nu - 1):
            geo.face((top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]), code, isle, tone)
            geo.face((low[j][i], low[j][i + 1], low[j + 1][i + 1], low[j + 1][i]), under, isle, tone)


def _sleeve_fine(geo, m, r, w, code, light, emit):
    """Clamp in two halves with bolts; the light shows between its jaws."""
    if light is None:
        lathe(geo, [(-w, r * 0.95), (-w * 0.95, r * 1.22), (-w * 0.8, r * 1.32), (-w * 0.3, r * 1.32), (-w * 0.22, r * 1.2), (w * 0.22, r * 1.2),
                (w * 0.3, r * 1.32), (w * 0.8, r * 1.32), (w * 0.95, r * 1.22), (w, r * 0.95)], m, 14, code,
              wear=[0, 0.5, 0.9, 0.9, 0.2, 0.2, 0.9, 0.9, 0.5, 0], cap=(False, False))
    else:
        lathe(geo, [(-w, r * 0.95), (-w * 0.95, r * 1.25), (-w * 0.85, r * 1.36), (-w * 0.42, r * 1.36), (-w * 0.32, r * 1.28), (-w * 0.3, r * 1.08),
                (0, r * 1.12), (w * 0.3, r * 1.08), (w * 0.32, r * 1.28), (w * 0.42, r * 1.36), (w * 0.85, r * 1.36),
                    (w * 0.95, r * 1.25), (w, r * 0.95)], m, 14, codes=[code, code, code, code, RUBBER, light, light, RUBBER, code, code, code, code],
                    wear=[0, 0.5, 0.9, 0.9, 0.8, 0, 0, 0, 0.8, 0.9, 0.9, 0.5, 0],
              emit=[0, 0, 0, 0, 0, emit * 0.6, emit, emit * 0.6, 0, 0, 0, 0, 0], cap=(False, False))  # fmt: skip
    for s in (1, -1):  # flanges where the halves meet
        box(geo, (r * 0.5, r * 0.34, w * 1.5), m @ move(s * r * 1.46, 0, 0), r * 0.06, code)
        for z in (-0.4, 0.4):
            lathe(geo, [(-r * 0.32, r * 0.09), (r * 0.32, r * 0.09)], m @ move(s * r * 1.55, 0, w * z) @ rotate("x", 90), 6, BARE)


def _fin_fine(geo, roots, tips, bows, rng, lights, ray, web, codes, glow, up):
    """Rays in joints, like those of a fish, that bend towards their tips, and between them a skin of
    iron foil with its own fine rays, hollow at the free edge."""
    curves, many = [], 15
    t = np.linspace(0, 1, many)
    for root, tip, bow in zip(roots, tips, bows):
        root, tip, bow = vec(*root), vec(*tip), vec(*bow)
        curves.append(root + (tip - root) * t[:, None] + bow * (4 * t * (1 - t) - 0.35 * t**4 + 0.35 * t)[:, None])
    for i, c in enumerate(curves):
        size = ray * (1.35 if i == 0 else 1.0)
        section = []
        for k in range(11):
            f = k / 11
            r = size * (1 - 0.86 * f**0.9)
            section += [(f, r * 0.96), (f + 0.02, r * 1.06), (f + 0.034, r * 0.98)]
        bent(geo, list(c), [*section, (1.0, size * 0.05)], 9 if ray > 0.9 else 7, codes[1], wear=[0.3] * (len(section) + 1),
                tone=0.35 + 0.1 * (i % 3), squash=0.85, up=up, turn=16)
    for one, two in zip(curves, curves[1:]):
        reach = float(rng.uniform(0.86, 0.94))

        def at(u, v, depth, one=one, two=two, reach=reach):
            f = np.clip(v * (reach - 0.17 * math.sin(math.pi * u) - 0.012 * math.sin(u * 19)), 0, 1)
            p, q = (np.array([np.interp(f, t, c[:, k]) for k in range(3)]) for c in (one, two))
            sag = 0.9 * web * math.sin(math.pi * u) * math.sin(math.pi * min(1, v * 1.1)) - 0.15 * web * abs(math.sin(u * math.pi * 3))
            return p * (1 - u) + q * u + up * (web * (1 - 0.55 * v) - depth * (1 - 0.55 * v) + sag)

        us, vs = np.linspace(0, 1, 7), np.linspace(0, 1, 11)
        isle, shade = Geo.new_isle(), float(rng.uniform(0.3, 0.7))
        top, low = ([[geo.vert(at(u, v, depth), 0.9 if v > 0.99 else 0.05) for u in us] for v in vs] for depth in (0.0, web * 2))
        for j in range(len(vs) - 1):
            for k in range(len(us) - 1):
                paint = codes[1] if j == len(vs) - 2 else codes[0]
                for sheet in (top, low):
                    geo.face((sheet[j][k], sheet[j][k + 1], sheet[j + 1][k + 1], sheet[j + 1][k]), paint, isle, shade)
        rim = lambda sheet: [*sheet[0], *(row[-1] for row in sheet[1:]), *sheet[-1][-2::-1], *(row[0] for row in sheet[-2:0:-1])]  # noqa: E731
        geo.strip(rim(top), rim(low), codes[1], isle, shade)
        for u in (0.25, 0.75):  # fine rays in the skin, on both of its sides
            for depth in (-0.03, web * 2 + 0.03):
                bent(geo, [at(u + 0.05 * math.sin(v * 5) * (1 - 2 * (u > 0.5)), v, depth) for v in np.linspace(0.04, 0.99, 6)],
                        [(0, ray * 0.17), (0.7, ray * 0.10), (1, ray * 0.04)], 5, codes[1], wear=[0.4] * 3, turn=25)
        if lights is None:
            continue
        for s in (1, -1):
            isle, rows = Geo.new_isle(), []
            for v in np.linspace(0.08, 0.93, 16):
                w = 0.072 * math.sin(math.pi * (v - 0.02)) ** 0.7
                rows.append([lights.vert(at(0.5 + d * w, v, web * (1 - s) - s * (0.05 + high)), 0, e * glow * (0.4 + 0.6 * v)) for d, e,
                        high in ((-1, 0.35, 0), (-0.45, 0.9, 0.10), (0.45, 0.9, 0.10), (1, 0.35, 0))])
            for a, b in zip(rows, rows[1:]):
                for k in range(3):
                    q = (a[k], a[k + 1], b[k + 1], b[k])
                    c = np.cross(lights.v[q[1]] - lights.v[q[0]], lights.v[q[2]] - lights.v[q[0]])
                    if np.dot(c, up * s) > 0:  # game space is left-handed, see shipkit.decal
                        q = q[::-1]
                    lights.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


def helix(geo, m, radius, z0, z1, turns, wire, code=PRIMARY, sides=8, tone=0.5, ends=0.0):
    """Coil of one single wire around the z axis. `ends` leads both ends out by so many metres."""
    count = int(turns * 26)
    a = np.linspace(0, turns * 2 * math.pi, count + 1)
    p = np.stack([np.cos(a) * radius, np.sin(a) * radius, np.linspace(z0, z1, count + 1)], -1)
    if ends:
        p = np.concatenate([[p[0] + (ends, 0, -wire * 0.2)], p, [p[-1] + (math.cos(a[-1]) * ends, math.sin(a[-1]) * ends, wire * 0.2)]])
    p = p @ m[:3, :3].T + m[:3, 3]
    way = unit(np.gradient(p, axis=0))
    axis = m[:3, 2]
    side = unit(np.cross(axis, way))
    other = np.cross(way, side)
    t = np.arange(sides) * 2 * math.pi / sides
    isle = Geo.new_isle()
    rings = [geo.verts(c + wire * (np.cos(t)[:, None] * s + np.sin(t)[:, None] * o), 0.25) for c, s, o in zip(p, side, other)]
    charts = finekit.wrap(geo, rings)
    for k, (one, two) in enumerate(zip(rings, rings[1:])):
        geo.strip(one, two, code, isle, tone, uv=(charts[k], charts[k + 1]))
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[-1], code, isle, tone)


def bushing(geo, m, radius, long, discs=3, metal=PRIMARY):
    """Terminal: a bolted foot, a glazed insulator and a stud on top with a nut, along the z axis."""
    r = radius
    lathe(geo, [(-r * 0.4, r * 1.35), (r * 0.15, r * 1.35), (r * 0.25, r * 1.2), (r * 0.3, r * 0.7)], m, 14, SECONDARY, wear=[0, 0.8, 0.8, 0],
            cap=(False, False))
    for k in range(6):
        t = math.pi / 3 * k
        stud(geo, m @ move(math.cos(t) * r * 1.12, math.sin(t) * r * 1.12, r * 0.2) @ rotate("x", 90), r * 0.13)
    insulator(geo, m, r * 0.28, long * 0.8, r, discs, 16, 0.55, taper=0.85)
    lathe(geo, [(long * 0.78, r * 0.45), (long * 0.84, r * 0.62), (long * 0.9, r * 0.62), (long * 0.92, r * 0.3), (long * 1.06, r * 0.3),
            (long * 1.08, r * 0.2)], m, 10, codes=[metal, metal, BARE, metal, metal], wear=[0, 0.8, 0.8, 0.3, 0.9, 1], cap=(False, True))


def ball_net(geo, m, radius, wires, wire=0.16, code=PRIMARY):
    """Cage of bent wires around a ball of light: it is held, not painted on."""
    for k in range(wires):
        turn, lean = 360 * k / wires, 22 * (-1) ** k
        turned = m @ rotate("z", turn) @ rotate("x", lean)
        lathe(geo, [(math.sin(x) * wire, radius + math.cos(x) * wire) for x in np.linspace(0, 2 * math.pi, 6)], turned @ rotate("y", 90), 22, code,
                wear=[0.5] * 6, cap=(False, False))
