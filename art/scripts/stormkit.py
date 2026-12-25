"""Copper, black iron and glazed insulators: building blocks of Tempest Crown, on top of shipkit.

These machines are electrical. Everything is either a conductor (bare copper, the primary paint),
a carrier (black iron, the secondary) or an insulator (black glaze, the lens surface), and light
only stands where a charge sits: in windings, gaps and points.
"""

import math

import numpy as np
from shipkit import LENS, PRIMARY, SECONDARY, STRIP, Geo, lathe, look, unit, vec


def insulator(geo, m, z0, z1, radius, discs, sides=20, core=0.62, code=LENS, taper=1.0, lip=0.12):
    """Stack of glazed discs from z0 to z1: thin at the rim, each with a hollow under it."""
    step = (z1 - z0) / discs
    points, codes = [(z0, radius * core)], []
    for i in range(discs):
        k = 1 + (taper - 1) * (i + 0.5) / discs
        z = z0 + step * i
        points += [(z + step * 0.14, radius * core * k), (z + step * 0.20, radius * k), (z + step * (0.20 + lip), radius * k), (z + step * 0.72, radius * k * (core + 0.10)), (z + step, radius * k * core)]
        codes += [code, code, code, code, code]
    lathe(geo, points, m, sides, codes=codes, cap=(True, True))


def winding(geo, m, z0, z1, radius, turns, sides=24, code=PRIMARY, emit=0.0, top=None, bulge=0.8, tone=0.55):
    """Coil of thick wire around the z axis. With `emit` the code is a light, hottest outside."""
    pitch = (z1 - z0) / turns
    points, light = [], []
    for i in range(turns):
        r = radius if top is None else radius + (top - radius) * (i + 0.5) / turns
        for f, d, e in ((0.02, 0.0, 0.25), (0.25, 0.75, 0.8), (0.5, 1.0, 1.0), (0.75, 0.75, 0.8), (0.98, 0.0, 0.25)):
            points.append((z0 + pitch * (i + f), r + pitch * 0.5 * bulge * d))
            light.append(emit * e)
    lathe(geo, points, m, sides, code, emit=light, wear=[0.15] * len(points), cap=(True, True), tone=tone)


def torus(geo, m, z, radius, tube, sides=28, around=10, code=PRIMARY, tall=1.0, tone=0.5, wear=0.2, inner=None, emit=0.7):
    """Ring around the z axis; `inner` is the light on the side that faces the axis."""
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
    isle = Geo.new_isle()
    nu, nv = len(us), len(vs)
    top = [[geo.vert(at(u, v, 0.0), 0.0) for u in us] for v in vs]
    low = [[geo.vert(at(u, v, thick), 0.0) for u in us] for v in vs]
    for j in range(nv - 1):
        for i in range(nu - 1):
            border = edge and (i in (0, nu - 2) or j in (0, nv - 2))
            geo.face((top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]), rim if border else code, isle, tone)
            geo.face((low[j][i], low[j][i + 1], low[j + 1][i + 1], low[j + 1][i]), under, isle, tone)
    ring = [(0, i) for i in range(nu)] + [(j, nu - 1) for j in range(1, nv)] + [(nv - 1, i) for i in range(nu - 2, -1, -1)] + [(j, 0) for j in range(nv - 2, 0, -1)]
    for (j0, i0), (j1, i1) in zip(ring, ring[1:] + ring[:1]):
        geo.face((top[j0][i0], top[j1][i1], low[j1][i1], low[j0][i0]), rim, isle, tone)
    for j, i in ring:
        geo.wear[top[j][i]] = 0.8


def horn(geo, path, radii, code=PRIMARY, sides=8, tone=0.5, up=(0, 1, 0), flat=1.0, steps=3):
    """Tapering conductor along a smooth curve."""
    path = np.array(path, float)
    count = len(path)
    fine = np.linspace(0, count - 1, (count - 1) * steps + 1)
    slope = np.gradient(path, axis=0)
    points, sizes = [], []
    for t in fine:
        i = min(int(t), count - 2)
        f = t - i
        points.append((2 * f**3 - 3 * f**2 + 1) * path[i] + (f**3 - 2 * f**2 + f) * slope[i] + (-2 * f**3 + 3 * f**2) * path[i + 1] + (f**3 - f**2) * slope[i + 1])
        sizes.append(radii[i] * (1 - f) + radii[i + 1] * f)
    isle = Geo.new_isle()
    rings = []
    a = np.arange(sides) * 2 * math.pi / sides
    for k, (p, r) in enumerate(zip(points, sizes)):
        d = unit(points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)])
        side = unit(np.cross(vec(*up), d))
        other = np.cross(d, side)
        rings.append(geo.verts(p + np.cos(a)[:, None] * side * r + np.sin(a)[:, None] * other * r * flat, 0.25))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, code, isle, tone)
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[-1], code, isle, tone)
    return points


def sleeve(geo, points, share, radius, width=1.4, code=SECONDARY, light=None, emit=0.7, sides=9):
    """Clamp around a conductor made by `horn`; with `light` a glowing gap in its middle."""
    k = int(share * (len(points) - 1))
    m = look(points[k], points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)], (0.1, 1, 0.2))
    r, w = radius, width / 2
    if light is None:
        lathe(geo, [(-w, r * 0.9), (-w * 0.8, r * 1.35), (w * 0.8, r * 1.35), (w, r * 0.9)], m, sides, code, wear=[0, 1, 1, 0], cap=(False, False))
        return
    lathe(geo, [(-w, r * 0.9), (-w * 0.9, r * 1.4), (-w * 0.35, r * 1.4), (-w * 0.3, r * 1.12), (w * 0.3, r * 1.12), (w * 0.35, r * 1.4), (w * 0.9, r * 1.4), (w, r * 0.9)], m, sides, codes=[code, code, code, light, code, code, code],
          wear=[0, 1, 1, 0, 0, 1, 1, 0], emit=[0, 0, 0, emit, emit, 0, 0, 0], cap=(False, False))  # fmt: skip


def fin(geo, roots, tips, bows, rng, lights=None, ray=0.9, web=0.30, codes=(SECONDARY, PRIMARY), glow=0.6, steps=6, up=(0, 1, 0)):
    """Fin of a fish: copper rays from `roots` to `tips` with plates of black iron between them.
    `bows` bends each ray sideways in its middle. `lights` takes a line of light along the rays."""
    up = unit(vec(*up))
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
                    rows.append([lights.vert(at(0.5 + d * w, v, web * (1 - s) - s * 0.06), 0, e * glow * (0.4 + 0.6 * v)) for d, e in ((-1, 0.4), (0, 1), (1, 0.4))])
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

