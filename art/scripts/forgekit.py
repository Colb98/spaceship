"""Iron and embers: building blocks of the war machines of chapter 3, on top of shipkit.

Their armour is cast iron over fire. A crust of broken plates lies on a glowing bed, so light
stands in every crack; `setStripGlow` of the part brings it from dull to white. The crust is
shell, which also takes the baked light, so a heated plate glows as a whole.
"""

import math

import bmesh
import numpy as np
from shipkit import (
    BARE, ENGINE, HIDDEN, HOT, LAMP, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, STRIP, Geo, Loft, Surface, box, lathe, look, matrix,
    move, panel_grid, pipe, plate, prism, rotate, seam, skin, slab, unit, vec,
)  # fmt: skip
from stationkit import quad


class Sheet(Surface):
    """Any surface given as a function (a, b) -> points, with a hint which way is out."""

    def __init__(self, function, outward, eps=(0.05, 0.05)):
        self.function, self.outward, self.eps = function, outward, eps

    def points(self, a, b):
        return self.function(np.asarray(a, float), np.asarray(b, float))

    def at(self, a, b):
        p, n = super().at(a, b)
        way = self.outward(p) if callable(self.outward) else np.asarray(self.outward, float)
        flip = np.sign(np.sum(n * way, -1, keepdims=True))
        return p, n * np.where(flip == 0, 1, flip)


def _clip(polygon, point, normal):
    """The part of a convex polygon on the near side of a line."""
    out = []
    for i, p in enumerate(polygon):
        q = polygon[(i + 1) % len(polygon)]
        dp, dq = np.dot(p - point, normal), np.dot(q - point, normal)
        if dp <= 0:
            out.append(p)
        if dp * dq < 0:
            out.append(p + (q - p) * dp / (dp - dq))
    return out


def shatter(outline, seeds, rng, small=0.04):
    """Cells around random seeds in a convex outline: how a cast plate cracks."""
    outline = [np.array(p, float) for p in outline]
    low, high = np.min(outline, 0), np.max(outline, 0)
    size = high - low
    points = []
    while len(points) < seeds:
        best, reach = None, -1.0
        for _ in range(8):  # the one farthest from the others: cells of similar size
            p = low + rng.uniform(0, 1, 2) * size
            if len(_clip_all(outline, p)) == 0:
                continue
            gap = min([np.linalg.norm((p - q) / size) for q in points], default=1.0)
            if gap > reach:
                best, reach = p, gap
        if best is not None:
            points.append(best)
    cells = []
    for i, p in enumerate(points):
        cell = outline
        for j, q in enumerate(points):
            if i != j and len(cell) > 2:
                cell = _clip(cell, (p + q) / 2, (q - p) / size**2 * float(np.prod(size)))
        tidy = []
        for k, c in enumerate(cell):
            if np.linalg.norm((c - cell[k - 1]) / size) > small:
                tidy.append(c)
        if len(tidy) > 2:
            cells.append([tuple(c) for c in tidy])
    return cells


def _clip_all(outline, p):
    side = 0
    for i, a in enumerate(outline):
        b = outline[(i + 1) % len(outline)]
        turn = np.sign((b - a)[0] * (p - a)[1] - (b - a)[1] * (p - a)[0])
        if side and turn and turn != side:
            return []
        side = side or turn
    return [p]


def crust(geo, surface, outline, seeds, rng, thick=1.6, bed=-3.0, gap=0.35, bevel=0.35, emit=0.7, codes=(SHELL, SHELL, PRIMARY), step=None, rough=0.5,
          rim=0.0):  # fmt: skip
    """Cast plate that has cracked: fragments over a glowing bed. `bed` is how deep it is."""
    plate(geo, surface, outline, [(0, bed, 0), (0, -0.25, 0.5), (0.25, 0.0, 0.6)], SHELL, fill_code=STRIP, emit=emit, da=step, db=step, tone=0.2)
    for cell in shatter(outline, seeds, rng):
        high = thick * float(rng.uniform(1 - rough, 1 + rough * 0.4))
        code = codes[int(rng.integers(len(codes)))]
        rings = [(gap, -0.3, 0), (gap * 1.1, high - bevel, 0.6), (gap * 1.1 + bevel, high, 0.9)]
        if rim:
            rings.append((gap * 1.1 + bevel + rim, high, 0))
        plate(geo, surface, cell, rings, code, da=step, db=step, tone=float(np.clip(rng.normal(0.45, 0.2), 0, 1)))


def ball_crust(geo, radius, rng, subdivisions=1, thick=0.12, gap=0.05, emit=0.8, lost=0.0, code=SHELL, squash=(1, 1, 1), jitter=0.16, light=STRIP):
    """The same crust on a ball at the origin: iron, or slag that has begun to cool. The heat in
    the rims of the tiles is painted, so this works without `spill`."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions + 1, radius=1.0)
    squash = np.array(squash, float)
    bump = {v.index: float(rng.uniform(-0.05, 0.06)) for v in bm.verts}
    isle = Geo.new_isle()
    ids = [geo.vert(np.array(v.co) * radius * (1 - thick) * squash, 0, emit * float(rng.uniform(0.35, 1.0))) for v in bm.verts]
    middles = {}
    for f in bm.faces:
        geo.face([ids[v.index] for v in f.verts], light, isle)
        c = unit(np.array(f.calc_center_median()) + rng.normal(0, jitter * 0.5 / (subdivisions + 1), 3))
        middles[f] = c
    for v in bm.verts:
        if rng.random() < lost:
            continue
        centre = unit(np.array(v.co))
        ring = [middles[f] for f in v.link_faces]
        side = unit(np.cross(centre, (0.3, 0.9, 0.2)))
        other = np.cross(centre, side)
        ring.sort(key=lambda p: math.atan2(np.dot(p, other), np.dot(p, side)))
        ring = np.array(ring)
        middle = unit(ring.mean(0))
        high = 1 + bump[v.index]
        tile = Geo.new_isle()
        Geo.painted.add(tile)
        size = float(np.linalg.norm(ring - middle, axis=1).mean())
        rows = []
        for inset, lift, wear in ((gap, 1 - thick * 1.3, 0.9), (gap, high - gap * 0.7, 0.42), (gap * 1.9, high, 0.30), (gap * 1.9 + (size - gap * 1.9) * 0.4, high + 0.012, 0.05)):
            p = middle + (ring - middle) * (1 - inset / size)
            rows.append(geo.verts(unit(p) * lift * radius * squash, wear))
        shade = float(np.clip(rng.normal(0.45, 0.22), 0, 1))
        geo.strip(rows[0], rows[1], code, tile, shade)
        geo.strip(rows[1], rows[2], code, tile, shade)
        geo.strip(rows[2], rows[3], code, tile, shade)
        geo.face(rows[0], HIDDEN, tile)
        geo.face(rows[3], code, tile, shade)
    bm.free()


def section(w, front, back, c):
    """Right half of a chamfered box. Local y is up: `front` above, `back` below the axis."""
    return [(w - c, front), (w, front - c), (w, -back + c), (w - c, -back)]


def cast(geo, loft, cuts, pick, rng, gap=0.45, height=1.0, bevel=0.35, inset=0.9, slant=0.0, corner=0.0, da=None, core=MACHINERY, facets=range(8), stations=None):
    """Heavy plates on a body. `cuts` are the places along it where one plate ends and the next
    begins, `pick(bay, facet)` gives a code, None for an opening, or a dict for `panel_grid`."""
    skin(geo, loft, -inset, stations or max(2, len(cuts)), core, z=(cuts[0], cuts[-1]) if stations is None else None)
    slants = [slant * (0.5 - (i in (1, 2))) for i in range(4)]

    def spec(bay, facet):
        found = pick(bay, facet)
        if found is None:
            return None
        style = found if isinstance(found, dict) else {"code": found}
        tall = height * float(rng.uniform(0.75, 1.3))
        out = {"height": tall, "bevel": bevel, "support": 0, "db": None, "tone": float(np.clip(rng.normal(0.5, 0.22), 0, 1)), **style}
        if corner and "cuts" not in out:
            share = {i: (corner, 0.16) for i in range(4) if rng.random() < 0.55}
            if share:
                out["cuts"] = share
        return out

    panel_grid(geo, loft, [seam(z, slants) for z in cuts], facets, spec, gap=gap, da=da, db=None)


def ember(geo, loft, z, width=1.0, proud=0.1, emit=0.6):
    """Ring of heat in the gap between two rows of plates: the fire inside shows there."""
    b = np.arange(loft.k * 2) / 2
    rings = []
    heat = 0.55 + 0.45 * np.sin(np.arange(len(b)) * 2.4 + z * 3.7)  # hotter here than there
    for zi, k in ((z - width / 2, 0.35), (z, 1.0), (z + width / 2, 0.35)):
        a = np.full(len(b), float(zi))
        _, n0 = loft.at(a, b - 0.03)
        _, n1 = loft.at(a, b + 0.03)
        rings.append(geo.verts(loft.points(a, b) + unit(n0 + n1) * proud))
        for i, h in zip(rings[-1], heat):
            geo.emit[i] = emit * k * float(h)
    isle = Geo.new_isle()
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, STRIP, isle)
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[-1], HIDDEN, isle)


def limb(p, q, sizes, up=(0, 0, 1)):
    """Loft from p to q. `sizes` lists (share of the way, half width, front, back, chamfer)."""
    p, q = vec(*p), vec(*q)
    long = float(np.linalg.norm(q - p))
    return Loft([(share * long, section(w, f, b, c)) for share, w, f, b, c in sizes], m=look(p, q - p, up)), long


def drum(geo, m, radius, half, sides=24, code=SECONDARY, rim=BARE, hub=HOT, bolts=8, light=None):
    """Joint: a thick disc around the z axis of `m`, finished on both ends."""
    r = radius
    for s in (1, -1):
        end = m if s > 0 else m @ rotate("y", 180)
        glow = [RUBBER] if light is None else [light]
        lathe(geo, [(-0.01, r), (half * 0.72, r), (half * 0.80, r * 0.96), (half * 0.80, r * 0.80), (half * 0.70, r * 0.78), (half * 0.70, r * 0.66), (half * 0.95, r * 0.62),
                    (half, r * 0.56), (half, r * 0.28), (half * 0.86, r * 0.26), (half * 0.86, 0)], end, sides,
              codes=[code, rim, code, RUBBER, *glow, code, rim, hub, RUBBER, hub], wear=[0, 1, 1, 0.3, 0, 0, 0.6, 1, 0.5, 0, 0], emit=[0, 0, 0, 0, 0.7, 0.7, 0, 0, 0, 0, 0],
              cap=(False, False), tone=0.45)  # fmt: skip
        for k in range(bolts):
            t = 2 * math.pi * k / bolts
            lathe(geo, [(0, r * 0.05), (half * 0.10, r * 0.05), (half * 0.13, r * 0.035)], end @ move(math.cos(t) * r * 0.42, math.sin(t) * r * 0.42, half * 0.99), 6, BARE,
                  wear=[0, 1, 1], cap=(False, True))  # fmt: skip


def gear(geo, m, radius, width, teeth, code=SECONDARY, inner=0.72, tone=0.5):
    """Toothed ring around the z axis of `m`."""
    isle = Geo.new_isle()
    rows = [[], [], [], []]
    for k in range(teeth):
        for share, r in ((0.0, 0.90), (0.18, 1.0), (0.46, 1.0), (0.64, 0.90)):
            t = 2 * math.pi * (k + share) / teeth
            c, s = math.cos(t), math.sin(t)
            for row, (rr, z) in zip(rows, ((inner, -1), (r, -1), (r, 1), (inner, 1))):
                row.append(m[:3, :3] @ vec(c * rr * radius, s * rr * radius, z * width / 2) + m[:3, 3])
    loops = [geo.verts(row, w) for row, w in zip(rows, (0, 0.8, 0.8, 0))]
    for a, b in zip(loops, [*loops[1:], loops[0]]):
        geo.strip(a, b, code, isle, tone)


def ram(geo, p, q, radius, stroke=0.5, sides=10, body=SECONDARY, code=BARE):
    """Hydraulic cylinder from p to q."""
    p, q = vec(*p), vec(*q)
    d = q - p
    long = float(np.linalg.norm(d))
    r = radius
    lathe(geo, [(0, r * 0.7), (long * 0.02, r), (long * stroke, r), (long * stroke + r * 0.1, r * 1.18), (long * stroke + r * 0.7, r * 1.18), (long * stroke + r * 0.8, r * 0.62), (long, r * 0.62)],
          look(p, d, (0.3, 0.2, 1)), sides, codes=[body, body, body, HOT, body, code], wear=[0, 1, 0.3, 1, 1, 0, 0], tone=0.5)  # fmt: skip
    for end, k in ((p, 1.25), (q, 1.05)):
        lathe(geo, [(-r, r * k * 0.8), (-r * 0.8, r * k), (r * 0.8, r * k), (r, r * k * 0.8)], look(end, np.cross(d, (0.1, 0.2, 1)), d), 10, body, wear=[1, 1, 1, 1])


def hoop(geo, m, radius, z, width, proud=0.8, sides=24, emit=0.8, frame=SECONDARY, light=STRIP):
    """Band around a drum with a line of light in it."""
    r, w = radius + proud, width / 2
    lathe(geo, [(z - w * 2.2, radius - 0.4), (z - w * 2.0, r), (z - w, r), (z - w, r - proud * 0.45), (z + w, r - proud * 0.45), (z + w, r), (z + w * 2.0, r), (z + w * 2.2, radius - 0.4)],
          m, sides, codes=[frame, frame, RUBBER, light, RUBBER, frame, frame], wear=[0, 1, 0.6, 0, 0, 0.6, 1, 0], emit=[0, 0, 0, emit, emit, 0, 0, 0], cap=(False, False))  # fmt: skip


def chimney(geo, foot, top, radius, rng, bands=5, sides=20, mouth=0.75, flare=1.18):
    """Smoke stack of riveted rings, tinted by the heat, with embers in its mouth."""
    foot, top = vec(*foot), vec(*top)
    m = look(foot, top - foot, (0, 0, 1))
    long = float(np.linalg.norm(top - foot))
    r = radius
    points, codes, wear = [(0, r * 1.12), (long * 0.03, r * 1.12)], [SECONDARY], [0, 1]
    for i in range(bands):
        z0, z1 = long * (0.04 + 0.86 * i / bands), long * (0.04 + 0.86 * (i + 1) / bands)
        k = 1 - 0.10 * i / bands
        points += [(z0, r * k * 0.97), (z1 - long * 0.022, r * (k - 0.02) * 0.96), (z1 - long * 0.020, r * k * 1.07), (z1, r * k * 1.07)]
        codes += [SECONDARY, (PRIMARY, HOT)[i % 2] if i < bands - 1 else HOT, SECONDARY, BARE if i % 2 else SECONDARY]
        wear += [0, 0, 1, 1]
    rim = r * flare
    points += [(long * 0.915, r * 0.90), (long * 0.955, rim * 0.96), (long, rim), (long, rim * 0.84), (long * 0.93, r * 0.76)]
    codes += [SECONDARY, HOT, SECONDARY, SECONDARY, HOT]
    wear += [0, 0.5, 1, 1, 0]
    lathe(geo, points, m, sides, codes=codes, wear=wear, cap=(False, False), tone=0.55)
    lathe(geo, [(long * 0.92, r * 0.8), (long * 0.94, r * 0.74), (long * 0.945, r * 0.3), (long * 0.94, 0)], m, sides, codes=[HIDDEN, ENGINE, ENGINE], emit=[0.2, 0.35, mouth, mouth], cap=(False, False))
    for k in range(6):  # stays that run up the outside
        t = 2 * math.pi * (k + 0.5) / 6
        c, s = math.cos(t), math.sin(t)
        slab(geo, (r * 0.10, r * 0.16, long * 0.86), m @ matrix(vec(c * r * 1.03, s * r * 1.03, long * 0.47), vec(-s, c, 0), vec(c, s, 0), vec(0, 0, 1)), SECONDARY)
    return m, long


def molten(geo, m, radius, rng, sides=20, emit=1.0, floes=7, thick=0.35, squash=(1, 1)):
    """Surface of liquid metal at z = 0 of `m`, white in the middle, with slag that floats on it."""
    rings = [(-0.02 * radius, radius), (0.0, radius * 0.92), (0.012 * radius, radius * 0.55), (0.02 * radius, 0.0)]
    lathe(geo, rings, m, sides, ENGINE, emit=[0.35 * emit, 0.45 * emit, 0.8 * emit, emit], cap=(False, False), squash=squash)
    for _ in range(floes):
        t, d = rng.uniform(0, 2 * math.pi), radius * math.sqrt(rng.uniform(0.18, 0.75))
        size = radius * float(rng.uniform(0.10, 0.24))
        n = int(rng.integers(5, 8))
        outline = [(math.sin(a) * size * rng.uniform(0.7, 1.2), math.cos(a) * size * rng.uniform(0.7, 1.2)) for a in np.arange(n) * 2 * math.pi / n]
        at = m @ move(math.cos(t) * d * squash[0], math.sin(t) * d * squash[1], 0.02 * radius) @ rotate("x", 90)
        prism(geo, outline, thick, at, thick * 0.3, SHELL, tone=float(rng.uniform(0.2, 0.6)))


def claw(geo, points, sizes, tip=HOT, code=SECONDARY, up=(0, 1, 0)):
    """Jointed iron finger: straight members, each with armour on its back."""
    points = [vec(*p) for p in points]
    for i, (p, q) in enumerate(zip(points, points[1:])):
        w, h = sizes[i]
        w1, h1 = sizes[i + 1]
        last = i == len(points) - 2
        loft, long = limb(p, q, [(0, w, h, h, w * 0.35), (1, w1, h1, h1, w1 * 0.35)], up)
        skin(geo, loft, 0, 2, tip if last else code, tone=0.5)
        if not last:
            lathe(geo, [(-w1 * 1.12, h1 * 0.5), (-w1 * 1.10, h1 * 0.95), (-w1 * 0.95, h1 * 1.1), (w1 * 0.95, h1 * 1.1), (w1 * 1.10, h1 * 0.95), (w1 * 1.12, h1 * 0.5)], look(q, loft.m[:3, 0], up), 12,
                  codes=[BARE, SECONDARY, HOT, SECONDARY, BARE], wear=[0, 1, 1, 1, 1, 0])  # fmt: skip


def windows(geo, surface, spots, rng, size=1.0, lit=0.6, lift=0.1, code=LAMP, emit=(0.2, 0.8)):
    for a, b in spots:
        if rng.random() < lit:
            quad(geo, surface, a, b, size, size * float(rng.uniform(0.5, 1.3)), code, float(rng.uniform(*emit)), lift)


def cable(geo, points, radius, code=RUBBER, sides=6, smooth=2):
    pipe(geo, points, radius, sides, code, smooth=smooth)


def gantry(geo, a, b, width, up=(0, 1, 0), rail=1.6, lamps=6, code=SECONDARY):
    """Walkway from a to b with a railing and small lamps: it says how large the machine is."""
    a, b = vec(*a), vec(*b)
    m = look((a + b) / 2, b - a, up)
    long = float(np.linalg.norm(b - a))
    slab(geo, (width, width * 0.10, long), m, code)
    for s in (1, -1):
        for y in (0.55, 1.0):
            slab(geo, (0.22, 0.22, long), m @ move(s * width * 0.48, rail * y, 0), BARE)
    for k in range(lamps):
        z = (k + 0.5) / lamps * long - long / 2
        if k % 3 == 0:
            slab(geo, (width, rail, 0.25), m @ move(0, rail * 0.5, z), code)
        for s in (1, -1):
            box(geo, (0.7, 0.7, 0.9), m @ move(s * width * 0.5, rail * 1.1, z), 0.12, HOT)
