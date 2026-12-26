"""Iron and embers: building blocks of the war machines of chapter 3, on top of shipkit.

Their armour is cast iron over fire. A crust of broken plates lies on a glowing bed, so light
stands in every crack; `setStripGlow` of the part brings it from dull to white. The crust is
shell, which also takes the baked light, so a heated plate glows as a whole.
"""

import math

import bmesh
import finekit
import numpy as np
from shipkit import (
    BARE, ENGINE, HIDDEN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, STRIP, UPRIGHT, Geo, Loft, Plane, Surface, box, lathe,
    look, matrix, move, panel_grid, pipe, plate, prism, rotate, seam, skin, slab, unit, vec,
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
    if finekit.on():
        _crust_fine(geo, surface, outline, seeds, rng, thick, bed, gap, bevel, emit, codes, rough)
        return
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
        for inset, lift, wear in ((gap, 1 - thick * 1.3, 0.9), (gap, high - gap * 0.7, 0.42), (gap * 1.9, high, 0.30),
                (gap * 1.9 + (size - gap * 1.9) * 0.4, high + 0.012, 0.05)):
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


def cast(geo, loft, cuts, pick, rng, gap=0.45, height=1.0, bevel=0.35, inset=0.9, slant=0.0, corner=0.0, da=None, core=MACHINERY, facets=range(8),
        stations=None,
         wraps=None, rivet=0.45):  # fmt: skip
    """Heavy plates on a body. `cuts` are the places along it where one plate ends and the next
    begins, `pick(bay, facet)` gives a code, None for an opening, or a dict for `panel_grid`.

    For close views the plates run round the corners: `wraps(bay)` lists them as (b0, b1), and `pick`
    is asked for the facet in their middle. `rivet` is the size of the heads on them."""
    if finekit.on():
        _cast_fine(geo, loft, cuts, pick, gap, height, bevel, inset, slant, core, wraps, rivet)
        return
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
    if finekit.on():
        _ember_fine(geo, loft, z, width, proud, emit)
        return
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
    return Loft([(share * long, section(w, f, b, c)) for share, w, f, b, c in sizes], m=look(p, q - p, up), bulge=ROUND if finekit.on() else 0.0), long


def drum(geo, m, radius, half, sides=24, code=SECONDARY, rim=BARE, hub=HOT, bolts=8, light=None, back=True):
    """Joint: a thick disc around the z axis of `m`, finished on both ends, or without `back` on one."""
    if finekit.on():
        _drum_fine(geo, m, radius, half, code, rim, hub, bolts, light, back)
        return
    r = radius
    for s in (1, -1):
        end = m if s > 0 else m @ rotate("y", 180)
        glow = [RUBBER] if light is None else [light]
        lathe(geo, [(-0.01, r), (half * 0.72, r), (half * 0.80, r * 0.96), (half * 0.80, r * 0.80), (half * 0.70, r * 0.78), (half * 0.70, r * 0.66),
                (half * 0.95, r * 0.62),
                    (half, r * 0.56), (half, r * 0.28), (half * 0.86, r * 0.26), (half * 0.86, 0)], end, sides,
              codes=[code, rim, code, RUBBER, *glow, code, rim, hub, RUBBER, hub], wear=[0, 1, 1, 0.3, 0, 0, 0.6, 1, 0.5, 0, 0],
              emit=[0, 0, 0, 0, 0.7, 0.7, 0, 0, 0, 0, 0],
              cap=(False, False), tone=0.45)  # fmt: skip
        for k in range(bolts):
            t = 2 * math.pi * k / bolts
            lathe(geo, [(0, r * 0.05), (half * 0.10, r * 0.05), (half * 0.13, r * 0.035)], end @ move(math.cos(t) * r * 0.42, math.sin(t) * r * 0.42,
                    half * 0.99), 6, BARE,
                  wear=[0, 1, 1], cap=(False, True))  # fmt: skip


def gear(geo, m, radius, width, teeth, code=SECONDARY, inner=0.72, tone=0.5):
    """Toothed ring around the z axis of `m`."""
    if finekit.on():
        _gear_fine(geo, m, radius, width, teeth, code, inner, tone)
        return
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
    if finekit.on():
        _ram_fine(geo, p, q, radius, stroke, body, code)
        return
    p, q = vec(*p), vec(*q)
    d = q - p
    long = float(np.linalg.norm(d))
    r = radius
    lathe(geo, [(0, r * 0.7), (long * 0.02, r), (long * stroke, r), (long * stroke + r * 0.1, r * 1.18), (long * stroke + r * 0.7, r * 1.18),
            (long * stroke + r * 0.8, r * 0.62), (long, r * 0.62)],
          look(p, d, (0.3, 0.2, 1)), sides, codes=[body, body, body, HOT, body, code], wear=[0, 1, 0.3, 1, 1, 0, 0], tone=0.5)  # fmt: skip
    for end, k in ((p, 1.25), (q, 1.05)):
        lathe(geo, [(-r, r * k * 0.8), (-r * 0.8, r * k), (r * 0.8, r * k), (r, r * k * 0.8)], look(end, np.cross(d, (0.1, 0.2, 1)), d), 10, body,
                wear=[1, 1, 1, 1])


def hoop(geo, m, radius, z, width, proud=0.8, sides=24, emit=0.8, frame=SECONDARY, light=STRIP):
    """Band around a drum with a line of light in it."""
    if finekit.on():
        _hoop_fine(geo, m, radius, z, width, proud, emit, frame, light)
        return
    r, w = radius + proud, width / 2
    lathe(geo, [(z - w * 2.2, radius - 0.4), (z - w * 2.0, r), (z - w, r), (z - w, r - proud * 0.45), (z + w, r - proud * 0.45), (z + w, r),
            (z + w * 2.0, r), (z + w * 2.2, radius - 0.4)],
          m, sides, codes=[frame, frame, RUBBER, light, RUBBER, frame, frame], wear=[0, 1, 0.6, 0, 0, 0.6, 1, 0], emit=[0, 0, 0, emit, emit, 0, 0, 0],
          cap=(False, False))  # fmt: skip


def chimney(geo, foot, top, radius, rng, bands=5, sides=20, mouth=0.75, flare=1.18):
    """Smoke stack of riveted rings, tinted by the heat, with embers in its mouth."""
    foot, top = vec(*foot), vec(*top)
    m = look(foot, top - foot, (0, 0, 1))
    long = float(np.linalg.norm(top - foot))
    r = radius
    if finekit.on():
        _chimney_fine(geo, m, long, r, bands, mouth, flare)
        return m, long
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
    lathe(geo, [(long * 0.92, r * 0.8), (long * 0.94, r * 0.74), (long * 0.945, r * 0.3), (long * 0.94, 0)], m, sides, codes=[HIDDEN, ENGINE, ENGINE],
            emit=[0.2, 0.35, mouth, mouth], cap=(False, False))
    for k in range(6):  # stays that run up the outside
        t = 2 * math.pi * (k + 0.5) / 6
        c, s = math.cos(t), math.sin(t)
        slab(geo, (r * 0.10, r * 0.16, long * 0.86), m @ matrix(vec(c * r * 1.03, s * r * 1.03, long * 0.47), vec(-s, c, 0), vec(c, s, 0),
                vec(0, 0, 1)), SECONDARY)
    return m, long


def molten(geo, m, radius, rng, sides=20, emit=1.0, floes=7, thick=0.35, squash=(1, 1)):
    """Surface of liquid metal at z = 0 of `m`, white in the middle, with slag that floats on it."""
    if finekit.on():
        _molten_fine(geo, m, radius, sides, emit, floes, squash)
        return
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
    if finekit.on():
        _claw_fine(geo, points, sizes, tip, code, up)
        return
    for i, (p, q) in enumerate(zip(points, points[1:])):
        w, h = sizes[i]
        w1, h1 = sizes[i + 1]
        last = i == len(points) - 2
        loft, long = limb(p, q, [(0, w, h, h, w * 0.35), (1, w1, h1, h1, w1 * 0.35)], up)
        skin(geo, loft, 0, 2, tip if last else code, tone=0.5)
        if not last:
            lathe(geo, [(-w1 * 1.12, h1 * 0.5), (-w1 * 1.10, h1 * 0.95), (-w1 * 0.95, h1 * 1.1), (w1 * 0.95, h1 * 1.1), (w1 * 1.10, h1 * 0.95),
                    (w1 * 1.12, h1 * 0.5)], look(q, loft.m[:3, 0], up), 12,
                  codes=[BARE, SECONDARY, HOT, SECONDARY, BARE], wear=[0, 1, 1, 1, 1, 0])  # fmt: skip


def windows(geo, surface, spots, rng, size=1.0, lit=0.6, lift=0.1, code=LAMP, emit=(0.2, 0.8)):
    for a, b in spots:
        if rng.random() < lit:
            if finekit.on():
                loophole(geo, surface, a, b, size, lift, code, float(rng.uniform(*emit)))
                continue
            quad(geo, surface, a, b, size, size * float(rng.uniform(0.5, 1.3)), code, float(rng.uniform(*emit)), lift)


def cable(geo, points, radius, code=RUBBER, sides=6, smooth=2):
    pipe(geo, points, radius, sides, code, smooth=smooth)


def gantry(geo, a, b, width, up=(0, 1, 0), rail=1.6, lamps=6, code=SECONDARY):
    """Walkway from a to b with a railing and small lamps: it says how large the machine is."""
    if finekit.on():
        _gantry_fine(geo, a, b, width, up, rail, lamps, code)
        return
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


# --- for close views ------------------------------------------------------------------------
#
# What follows is used by models with `fine`, see finekit. The functions above call it by themselves,
# from the same arguments.

DICE = finekit.DICE
ROUND = (0.17, 0.025, 0.17, 0.025, 0.025)  # bulge of a chamfered box that turns its corners into arcs


def metres(surface, a, b):
    """How many metres one step of a and one step of b are, at a point of a surface."""
    e, f = (5 * x for x in surface.eps)
    p = surface.points(np.array([a - e, a + e, a, a], float), np.array([b, b, b - f, b + f], float))
    return np.maximum(np.array([np.linalg.norm(p[1] - p[0]) / (2 * e), np.linalg.norm(p[3] - p[2]) / (2 * f)]), 1e-6)


def soften(surface, outline, radius, steps=4):
    """Outline in (a, b) with round corners. The radius is in metres."""
    outline = np.array(outline, float)
    middle, out = outline.mean(0), []
    for i, p in enumerate(outline):
        before, after = outline[i - 1] - p, outline[(i + 1) % len(outline)] - p
        s = metres(surface, *(p + (middle - p) * 0.04))
        one, two = np.linalg.norm(before * s), np.linalg.norm(after * s)
        if np.dot(before * s, after * s) < -0.93 * one * two:
            out.append(p)
            continue
        r = min(radius, 0.42 * one, 0.42 * two)
        start, stop = p + before / one * r, p + after / two * r
        out += [start * (1 - t) ** 2 + p * 2 * t * (1 - t) + stop * t**2 for t in np.linspace(0, 1, steps)]
    return np.array(out)


def stud(geo, m, r, code=BARE, hexagon=False, tall=0.5):
    """Head of a rivet at a frame, y outwards, or of a bolt. There are thousands of them, so they are
    as small as they can be: a cone that its shading makes round, with one chart for all of it."""
    hexagon = hexagon and r > 0.55
    sides = 6 if hexagon or r > 0.42 else 5
    t = np.arange(sides) * 2 * math.pi / sides
    c, s, isle = np.cos(t), np.sin(t), Geo.new_isle()
    shape = ((1.0, -0.05, 0.4), (0.5, tall, 1.0))
    if hexagon:
        shape = ((1.0, -0.05, 0.3), (1.0, tall * 1.2, 0.9), (0.84, tall * 1.45, 1.0)) if r > 0.8 else ((1.0, -0.05, 0.3), (0.94, tall * 1.4, 1.0))
    rings, start = [], len(geo.v)
    for k, y, wear in shape:
        local = np.stack([c * r * k, np.full(sides, y * r), s * r * k], -1)
        rings.append(geo.verts(local @ m[:3, :3].T + m[:3, 3], wear))
    shift = DICE.uniform(-4, 4, 2)
    chart = [(shift[0] + c[i] * r * (2 - q), shift[1] + s[i] * r * (2 - q)) for q in range(len(shape)) for i in range(sides)]
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            f = (a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i])
            geo.face(f, code, isle, 0.5, uv=tuple(chart[j - start] for j in f))
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[-1], code, isle, 0.5, uv=tuple(chart[j - start] for j in rings[-1]))


def studs(geo, surface, outline, inset, spacing, high, r, code=BARE, edges=None):
    """Rivets inside the edges of an outline, `spacing` metres apart."""
    outline = np.array(outline, float)
    middle = outline.mean(0)
    for i, p in enumerate(outline):
        if edges is not None and i not in edges:
            continue
        d = outline[(i + 1) % len(outline)] - p
        long = np.linalg.norm(d * metres(surface, *(p + d * 0.5 + (middle - p - d * 0.5) * 0.05)))
        count = int((long - 3 * inset) / spacing) + 1
        if long < 3.5 * inset:
            continue
        for k in range(count):
            at = p + d * (0.5 if count == 1 else 1.7 * inset / long + (1 - 3.4 * inset / long) * k / (count - 1))
            s = metres(surface, *(at + (middle - at) * 0.02))
            way = d * s / np.linalg.norm(d * s)
            inward = np.array([-way[1], way[0]])
            inward = inward if np.dot(inward, (middle - at) * s) > 0 else -inward
            stud(geo, surface.frame(*(at + inward * inset / s), high), r, code)


def casting(geo, surface, outline, high, code=SECONDARY, tone=0.5, radius=2.4, edge=0.45, border=1.1, sink=0.3, dome=0.4, base=-1.4, rim=None,
        da=None, db=None,
            gap=0.0, rivet=0.0, spacing=5.0, edges=None, corners=3, rise=None):  # fmt: skip
    """Plate as a foundry makes it: thick, with round corners, and a flat border around a face that
    swells a little. `rivet` is the size of the heads along the border, `rim` its code. Without
    `corners` the outline is taken as it is. `rise` (from, to, height) lifts the plate along a."""
    outline = np.array(outline, float)
    low, far = outline.min(0), outline.max(0)
    middle, half = (low + far) / 2, (far - low) / 2
    rim = code if rim is None else rim
    rings = [(gap, base, 0), (gap, high - edge, 0.7), (gap + edge, high, 0.8)]
    codes = [code, rim]
    inset = gap + edge + border + sink * 0.8
    sides = [np.linalg.norm((q - p) * metres(surface, *((p + q) / 2 + (middle - (p + q) / 2) * 0.05))) for p, q in zip(outline, np.roll(outline, -1, 0))]
    if border and corners and min(sides) < 2.7 * inset:  # too narrow for a face of its own
        border *= 0.45
        rings.append((gap + edge + border, high, 0.0))
        codes.append(code)
        inset = gap + edge + border
    elif border:
        rings += [(gap + edge + border, high, 0.1), (gap + edge + border + sink * 0.8, high - sink, 0.0)]
        codes += [rim, code]

    def swell(a, b):
        out = dome * np.clip(1 - ((a - middle[0]) / half[0]) ** 2, 0, 1) * np.clip(1 - ((b - middle[1]) / half[1]) ** 2, 0, 1)
        return out if rise is None else out + rise[2] * np.clip((a - rise[0]) / (rise[1] - rise[0]), 0, 1) ** 1.5

    # An arc that is moved inwards by more than its radius would turn inside out
    plate(geo, surface, soften(surface, outline, max(radius, inset * 1.12), corners) if corners else outline, rings, code, codes, tone, da, db,
            fill_code=code, lift=swell)
    if rivet:
        studs(geo, surface, outline, gap + edge + border * 0.5, spacing, high, rivet, edges=edges)


def strap(geo, surface, points, width, high, code=SECONDARY, tone=0.5, base=-0.6, rivet=0.0, spacing=4.0, step=3.0, light=None, emit=0.5):
    """Band of iron along a line on a surface, given by (a, b) points. With `light` a glowing groove
    runs down its middle."""
    points = np.array(points, float)
    rough = surface.points(points[:, 0], points[:, 1])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rough, axis=0), axis=1))])
    count = max(len(points), int(along[-1] / step) + 1)
    t = np.unique(np.concatenate([along, np.linspace(0, along[-1], count)]))
    t = t[np.concatenate([[True], np.diff(t) > step * 0.2])]
    a, b = np.interp(t, along, points[:, 0]), np.interp(t, along, points[:, 1])
    p, n = surface.at(a, b)
    side = unit(np.cross(n, unit(np.gradient(p, axis=0))))
    w, e = width / 2, min(width, high) * 0.22
    rows = [(-w, base, 0), (-w, high - e, 0.6), (-w + e, high, 0.8), (w - e, high, 0.8), (w, high - e, 0.6), (w, base, 0)]
    codes = [code] * 6
    if light is not None:
        rows[3:3] = [(-w * 0.3, high, 0.5), (-w * 0.26, high - e, 0), (0, high - e * 0.9, 0), (w * 0.26, high - e, 0), (w * 0.3, high, 0.5)]
        codes[3:3] = [RUBBER, light, light, RUBBER, code]
    isle, rings = Geo.new_isle(), []
    for i in range(len(t)):
        rings.append([geo.vert(p[i] + side[i] * x + n[i] * y, wear, emit if light is not None and abs(x) < w * 0.29 else 0) for x, y, wear in rows])
    for one, two in zip(rings, rings[1:]):
        for k in range(len(rows)):
            j = (k + 1) % len(rows)
            geo.face((one[k], one[j], two[j], two[k]), codes[k] if k < len(rows) - 1 else HIDDEN, isle, tone)
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[-1], code, isle, tone)
    if rivet:
        count = max(1, int(along[-1] / spacing / 1.25))
        for x in (-0.62, 0.62) if width > rivet * 7 else (0.0,):
            for k in range(count):
                at = along[-1] * (k + 0.5) / count
                m = surface.frame(np.interp(at, along, points[:, 0]), np.interp(at, along, points[:, 1]), high)
                i = int(np.argmin(np.abs(t - at)))
                m[:3, 3] += side[i] * x * w
                stud(geo, m, rivet)
    return isle


def member(geo, loft, code=SECONDARY, tone=0.5, bevel=0.5, z=None, stations=4, tip=None):
    """Solid bar with round edges along a loft of eight facets, like those of `limb`."""
    z0, z1 = z or (loft.z0, loft.z1)
    bevel = min(bevel, (z1 - z0) * 0.2)
    small = np.linalg.norm(np.ptp(loft.points(np.full(8, (z0 + z1) / 2), np.arange(8.0)), axis=0)) < finekit.shipkit.FINE * 40
    bs = np.array([k + f for k in range(loft.k) for f in (((0, 0.5) if small else (0, 1 / 3, 2 / 3)) if k % 2 == 0 else (0,) if small else (0, 0.5))])
    rows = [(z0, bevel), *((x, 0) for x in np.linspace(z0 + bevel, z1 - bevel, stations)), (z1, bevel)]
    isle, rings = Geo.new_isle(), []
    for at, inset in rows:
        a = np.full(len(bs), at)
        _, n1 = loft.at(a, bs + 0.03)
        _, n0 = loft.at(a, bs - 0.03)
        n = n0 + n1
        n = n / np.maximum(np.sum(n * n, -1, keepdims=True) / 2, 0.5)
        rings.append(geo.verts(loft.points(a, bs) - n * inset, 0.5 if inset else 0.12))
    for i, (one, two) in enumerate(zip(rings, rings[1:])):
        geo.strip(one, two, tip if tip is not None and i > len(rings) - 3 else code, isle, tone)
    geo.face(rings[0], code, isle, tone, calm=True)
    geo.face(rings[-1], code if tip is None else tip, isle, tone, calm=True)


def bar(geo, p, q, w, h=None, code=SECONDARY, tone=0.5, up=(0, 1, 0), taper=1.0, bevel=0.4, stations=2):
    """Straight forged bar from p to q, `w` and `h` its half width and height."""
    h = w if h is None else h
    c = min(w, h) * 0.45
    loft, _ = limb(p, q, [(0, w, h, h, c), (1, w * taper, h * taper, h * taper, c * taper)], up)
    member(geo, loft, code, tone, bevel, stations=stations)
    return loft


def spline(points, shares):
    """Points at the given shares of the length of a smooth curve through `points`."""
    p = np.array(points, float)
    slope = np.gradient(p, axis=0)
    t = np.linspace(0, len(p) - 1, (len(p) - 1) * 24 + 1)
    i = np.minimum(t.astype(int), len(p) - 2)
    f = (t - i)[:, None]
    q = (2 * f**3 - 3 * f**2 + 1) * p[i] + (f**3 - 2 * f**2 + f) * slope[i] + (-2 * f**3 + 3 * f**2) * p[i + 1] + (f**3 - f**2) * slope[i + 1]
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    return np.stack([np.interp(np.asarray(shares) * s[-1], s, q[:, k]) for k in range(3)], -1), s[-1]


def bent(geo, path, section, sides=10, code=SECONDARY, codes=None, wear=None, emit=None, tone=0.5, turn=None, squash=1.0, up=(0, 1, 0), cap=(True, True)):
    """A lathe that follows a curve: horns, stacks, hoses. `section` lists (share of the way, radius)."""
    codes = codes or [code] * (len(section) - 1)
    wear, emit = wear or [0.15] * len(section), emit or [0.0] * len(section)
    turn = turn or (14.0 if max(r for _, r in section) > 2 else 20.0)  # degrees between two rings
    probe = np.linspace(0, 1, 65)
    way = unit(np.gradient(spline(path, probe)[0], axis=0))
    bend = np.concatenate([[0], np.cumsum(np.degrees(np.arccos(np.clip(np.sum(way[1:] * way[:-1], 1), -1, 1))))])
    rows, kinds = [(*section[0], wear[0], emit[0])], []
    for i in range(1, len(section)):
        (s0, r0), (s1, r1) = section[i - 1], section[i]
        steps = max(1, math.ceil(abs(np.interp(s1, probe, bend) - np.interp(s0, probe, bend)) / turn))
        for k in range(1, steps + 1):
            f = k / steps
            rows.append((s0 + (s1 - s0) * f, r0 + (r1 - r0) * f, wear[i - 1] * (1 - f) + wear[i] * f, emit[i - 1] * (1 - f) + emit[i] * f))
            kinds.append(codes[i - 1])
    shares = np.array([r[0] for r in rows])
    place = spline(path, shares)[0]
    way = np.stack([np.interp(shares, probe, way[:, k]) for k in range(3)], -1)
    side = unit(np.cross(vec(*up), way[0]))
    t = np.arange(sides) * 2 * math.pi / sides
    isle, rings = Geo.new_isle(), []
    for p, d, (_, r, worn, shine) in zip(place, unit(way), rows):
        side = unit(side - d * np.dot(side, d))
        rings.append(geo.verts(p + r * (np.cos(t)[:, None] * side + squash * np.sin(t)[:, None] * np.cross(d, side)), worn, shine))
    charts = finekit.wrap(geo, rings)
    for i, kind in enumerate(kinds):
        geo.strip(rings[i], rings[i + 1], kind, isle, tone, uv=(charts[i], charts[i + 1]))
    geo.face(rings[0], kinds[0] if cap[0] else HIDDEN, isle, tone)
    geo.face(rings[-1], kinds[-1] if cap[1] else HIDDEN, isle, tone)
    return place


def oven(geo, surface, outline, width, high, deep, light=ENGINE, emit=0.5, code=SECONDARY, rim=BARE, radius=2.0, tone=0.5, rivet=0.0, spacing=4.0,
        da=None, db=None):
    """Opening into the fire: a frame, walls that go down, and a glowing floor that is hotter in places."""
    e = width * 0.22
    rings = [(0, -deep - 0.5, 0), (0, high - e, 0.5), (e * 0.3, high - e * 0.3, 0.9), (e, high, 0.8), (width - e, high, 0.7), (width, high - e, 0.9),
            (width, high * 0.3, 0.2), (width * 1.1, -deep, 0)]
    start = len(geo.v)
    plate(geo, surface, soften(surface, outline, radius), rings, code, [code, rim, rim, code, rim, HOT, RUBBER], tone, da, db, emit=emit, fill_code=light)
    for i in range(start, len(geo.v)):
        if geo.emit[i]:
            geo.emit[i] *= float(DICE.uniform(0.6, 1.0))
    if rivet:
        studs(geo, surface, outline, width * 0.5, spacing, high, rivet)


def drip(geo, top, long, r, rng, down=(0, -1, 0), code=SHELL, heat=0.0, sway=0.12):
    """Slag that ran down and froze on the way: thin, with a drop at its end. `heat` still glows at
    the root."""
    top, down = vec(*top), unit(vec(*down))
    side = unit(np.cross(down, (0.3, 0.2, 1)))
    other = np.cross(down, side)
    path = [top + down * long * f + (side * math.sin(f * 5 + a) + other * math.cos(f * 4 + a)) * long * sway * f * 0.5 for a in (rng.uniform(0, 6),
            ) for f in (0, 0.35, 0.7, 1.0)]
    k = float(rng.uniform(0.75, 1.25))
    section = [(0, r * 1.9), (0.07, r * 1.25), (0.25, r * 0.8), (0.55, r * 0.5 * k), (0.78, r * 0.42), (0.9, r * 0.68 * k), (0.97, r * 0.5), (1.0, r * 0.08)]
    bent(geo, path, section, 8, code, wear=[heat, heat * 0.8, heat * 0.4, heat * 0.12, 0, 0, 0, 0], tone=float(rng.uniform(0.25, 0.75)), cap=(False, True))
    Geo.painted.add(Geo._isles)


def clot(geo, m, size, rng, heat=0.0, code=SHELL, rough=0.16, subdivisions=2):
    """Lump of slag at a matrix, `size` along its axes. `heat` glows in its hollows."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    p = np.array([v.co[:] for v in bm.verts])
    wave = sum(np.sin(p @ rng.normal(0, 2.2, 3) + rng.uniform(0, 6)) for _ in range(4)) / 2.6
    p = p * (1 + rough * wave)[:, None] * np.array(size, float)
    isle = Geo.new_isle()
    Geo.painted.add(isle)
    ids = [geo.vert(q, float(np.clip(heat * (0.55 - 0.75 * w), 0, 1))) for q, w in zip(p @ m[:3, :3].T + m[:3, 3], wave)]
    for f in bm.faces:
        geo.face([ids[v.index] for v in f.verts], code, isle, 0.45)
    bm.free()


def scab(geo, m, radius, width, high, rng, heat=0.6, sides=44, arc=(0, 360)):
    """Slag that has grown over a round rim: a ring of uneven width and height."""
    turn = np.radians(np.linspace(*arc, sides + 1))[: sides if arc[1] - arc[0] >= 360 else None]
    k = len(turn)
    noise = lambda waves: sum(np.sin(turn * w + rng.uniform(0, 6)) for w in waves) / len(waves)  # noqa: E731
    wide, tall = width * (1 + 0.35 * noise((3, 7, 11))), high * (1 + 0.55 * noise((4, 9, 13)))
    isle, rings = Geo.new_isle(), []
    Geo.painted.add(isle)
    for x, y, glow in ((-0.9, -0.9, 0.9), (-1.0, 0.0, 0.7), (-0.55, 0.8, 0.25), (0.1, 1.0, 0.05), (0.75, 0.6, 0.15), (1.0, -0.2, 0.5), (0.8, -1.0, 0.9)):
        r = radius + wide * x + 0.12 * width * noise((17, 23))
        z = tall * y + 0.1 * high * noise((19, 27))
        local = np.stack([np.cos(turn) * r, np.sin(turn) * r, z], -1)
        rings.append([geo.vert(p, float(np.clip(heat * glow * (1 + 0.6 * n), 0, 1))) for p, n in zip(local @ m[:3, :3].T + m[:3, 3], noise((5, 12, 21)))])
    whole = k == sides
    for a, b in zip(rings, rings[1:]):
        geo.strip(a, b, SHELL, isle, 0.4, closed=whole)
    geo.strip(rings[-1], rings[0], HIDDEN, isle, closed=whole)
    if not whole:
        geo.face([q[0] for q in rings], SHELL, isle)
        geo.face([q[-1] for q in rings], SHELL, isle)


def chain(geo, points, wire, long, code=BARE, tone=0.5):
    """Chain along a curve: links of `wire` metres thickness and `long` metres length."""
    _, total = spline(points, [0.0])
    count = max(2, round(total / (long - 2.2 * wire)))
    place, _ = spline(points, np.linspace(0, 1, count + 1))
    t = np.linspace(0, 2 * math.pi, 9)[:-1] + 0.39
    for i, (p, q) in enumerate(zip(place, place[1:])):
        m = look((p + q) / 2, q - p, (0.31, 0.2, 0.93)) @ rotate("z", 90 * (i % 2) + 20)
        ends = np.stack([np.cos(t) * long * 0.27, np.zeros(8), np.sin(t) * long * 0.27 + np.sign(np.sin(t)) * (long * 0.5 - long * 0.27 - wire)], -1)
        way = unit(np.roll(ends, -1, 0) - np.roll(ends, 1, 0))
        out = np.cross(way, (0, 1, 0))
        isle = Geo.new_isle()
        rings = []
        for c, o in zip(ends, out):
            local = np.array([c + wire * (o * math.cos(a) + vec(0, 1, 0) * math.sin(a)) for a in np.arange(5) * 2 * math.pi / 5])
            rings.append(geo.verts(local @ m[:3, :3].T + m[:3, 3], 0.45))
        for a, b in zip(rings, [*rings[1:], rings[0]]):
            geo.strip(a, b, code, isle, tone)


def flange(geo, p, way, radius, code=SECONDARY, count=6, thick=0.8, metal=BARE):
    """Joint of two pipes: a pair of collars with bolts through them."""
    m = look(p, way, (0.23, 0.35, 0.9))
    r, w = radius, thick
    lathe(geo, [(-w * 1.4, r), (-w, r * 1.18), (-w * 0.95, r * 1.5), (-w * 0.12, r * 1.52), (0, r * 1.42), (w * 0.12, r * 1.52), (w * 0.95, r * 1.5),
            (w, r * 1.18), (w * 1.4, r)], m, 12, code,
          wear=[0, 0.2, 0.9, 0.9, 0, 0.9, 0.9, 0.2, 0], cap=(False, False))
    for k in range(count):
        t = 2 * math.pi * (k + 0.5) / count
        for s in (1, -1):
            stud(geo, m @ move(math.cos(t) * r * 1.35, math.sin(t) * r * 1.35, s * w * 0.95) @ rotate("x", 90 if s > 0 else -90), min(r * 0.12, 0.5),
                    metal, True, 0.8)


def piping(geo, points, radius, code=HOT, flanges=(), straps=(), sides=12, tone=0.5, metal=SECONDARY):
    """Pipe along a curve, with flanges and plain bands at shares of its length."""
    bent(geo, points, [(0, radius), (1, radius)], sides, code, tone=tone, turn=11)
    for shares, build in ((flanges, None), (straps, "band")):
        for share in shares:
            (p, q), _ = spline(points, [share, min(1, share + 0.01)])
            if build:
                lathe(geo, [(-radius * 0.35, radius), (-radius * 0.3, radius * 1.14), (radius * 0.3, radius * 1.14), (radius * 0.35, radius)],
                        look(p, q - p, (0.2, 0.3, 0.9)), sides, metal,
                      wear=[0, 0.9, 0.9, 0], cap=(False, False))  # fmt: skip
            else:
                flange(geo, p, q - p, radius, metal, 6, radius * 0.22)


def valve(geo, m, r, code=PRIMARY, metal=BARE):
    """Hand wheel on a stem, y outwards. `r` is the radius of the wheel."""
    u = m @ UPRIGHT
    lathe(geo, [(-0.1 * r, 0.62 * r), (0.24 * r, 0.6 * r), (0.3 * r, 0.36 * r), (0.72 * r, 0.34 * r), (0.76 * r, 0.46 * r), (0.98 * r, 0.44 * r),
            (1.0 * r, 0.13 * r), (1.75 * r, 0.12 * r), (1.8 * r, 0.2 * r), (1.95 * r, 0.16 * r)],
          u, 9, codes=[SECONDARY, SECONDARY, SECONDARY, SECONDARY, BARE, metal, metal, metal, metal], wear=[0, 0.8, 0.3, 0.3, 0.9, 0.9, 0.3, 0.3, 1,
          1], cap=(False, True))
    ring = u @ move(0, 0, 1.6 * r)
    turn = np.linspace(0, 2 * math.pi, 6)
    lathe(geo, [(0.1 * r * math.sin(x), r + 0.1 * r * math.cos(x)) for x in turn], ring, 14, code, wear=[0.4] * 6, cap=(False, False), tone=0.7)
    for k in range(5):
        slab(geo, (0.12 * r, 0.10 * r, 0.9 * r), ring @ rotate("z", 72 * k) @ matrix(vec(0.5 * r, 0, 0), vec(0, 1, 0), vec(0, 0, 1), vec(1, 0, 0)), code, 0.7)


def gauge(geo, m, r, light=None):
    """Dial behind glass, y outwards, with a needle."""
    u = m @ UPRIGHT
    lathe(geo, [(-0.3 * r, 0.45 * r), (0.3 * r, 0.45 * r), (0.35 * r, 0.95 * r), (0.7 * r, r), (0.85 * r, 0.94 * r), (0.85 * r, 0.84 * r),
            (0.7 * r, 0.8 * r)], u, 16,
          codes=[SECONDARY, SECONDARY, SECONDARY, BARE, BARE, SECONDARY], wear=[0, 0.2, 0.6, 0.8, 1, 0.8, 0], cap=(False, False))
    lathe(geo, [(0.7 * r, 0.81 * r), (0.78 * r, 0.5 * r), (0.8 * r, 0)], u, 16, LENS if light is None else light, emit=[0.1, 0.2, 0.3], cap=(False, False))
    slab(geo, (0.08 * r, 0.04 * r, 0.62 * r), m @ move(0, 0.86 * r, 0) @ rotate("y", float(DICE.uniform(0, 360))) @ move(0, 0, 0.22 * r), BARE)


def innards(geo, surface, a0, a1, b0, b1, lift=-1.2, count=4):
    """What an opening in the armour shows: pipes side by side in the dark, clamps and a valve."""
    wide = metres(surface, (a0 + a1) / 2, (b0 + b1) / 2)[1] * (b1 - b0)
    r = min(1.5, wide / count * 0.32)
    for k in range(count):
        b = b0 + (b1 - b0) * (k + 0.5) / count
        jog = (b1 - b0) * 0.12 * math.sin(k * 2.1)
        p, n = surface.at(np.linspace(a0, a1, 6), b + jog * np.array([0, 0, 1, 1, 0, 0]))
        pipe(geo, list(p + n * (lift + r * 0.4)), r * float(DICE.uniform(0.6, 1.1)), 8, (HOT, SECONDARY, BARE)[k % 3])
    for f in (0.22, 0.74):
        a = a0 + (a1 - a0) * f
        strap(geo, surface, [(a, b0), (a, b1)], 1.8, lift + r * 1.7, SECONDARY, base=lift - 1)
    if wide > 7:
        valve(geo, surface.frame(a0 + (a1 - a0) * 0.48, b0 + (b1 - b0) * 0.4, lift + r), 1.5)


WRAPS = (((6.5, 8.5), (0.5, 2.5), (2.5, 4.5), (4.5, 6.5)), ((7.0, 8.0), (0.0, 1.5), (1.5, 3.0), (3.0, 4.0), (4.0, 5.5), (5.5, 7.0)))


def _cast_fine(geo, loft, cuts, pick, gap, height, edge, inset, slant, core, wraps, rivet):
    """Shells that run round the corners of a body, instead of one plate on each facet."""
    skin(geo, loft, -inset, np.linspace(cuts[0], cuts[-1], 2 * len(cuts) - 1), core, sub=3)
    bend = slant * (np.array([0, 1, 1, 0, 0, 1, 1, 0, 0]) - 0.5)
    for bay, (z0, z1) in enumerate(zip(cuts, cuts[1:])):
        for b0, b1 in wraps(bay) if wraps else WRAPS[bay % 2]:
            found = pick(bay, int((b0 + b1) / 2) % 8)
            shift0, shift1 = (float(np.interp(b % 8, np.arange(9), bend)) for b in (b0, b1))
            if found is None:
                innards(geo, loft, z0 + gap * 2, z1 - gap * 2, b0 + 0.06, b1 - 0.06, -inset)
                continue
            style = found if isinstance(found, dict) else {"code": found}
            for s in range(style.get("split", 1)):
                k0, k1 = (b0 + (b1 - b0) * (s + x) / style.get("split", 1) for x in (0, 1))
                c0, c1 = (shift0 + (shift1 - shift0) * (k - b0) / (b1 - b0) for k in (k0, k1))
                outline = [(z0 + c0, k0), (z0 + c1, k1), (z1 + c1, k1), (z1 + c0, k0)]
                high, tone = height * float(DICE.uniform(0.8, 1.25)), float(np.clip(DICE.normal(0.5, 0.2), 0, 1))
                size = min(z1 - z0, metres(loft, (z0 + z1) / 2, (k0 + k1) / 2)[1] * (k1 - k0))
                casting(geo, loft, outline, high, style["code"], tone, radius=min(3.2, size * 0.24), edge=edge, border=min(1.5, size * 0.09),
                        sink=min(0.45, high * 0.3), dome=size * 0.025, base=-inset * 0.9,
                        da=(z1 - z0) / 2 if z1 - z0 > 17 else None, db=1 / 3 if k1 - k0 > 0.6 else 0.25, gap=gap,
                        rivet=rivet if DICE.random() < 0.55 else 0, spacing=max(4.8, size * 0.45), edges=(0, 2) if DICE.random() < 0.7 else (1, 3), corners=3)  # fmt: skip
                if style.get("ribs", DICE.random() < 0.2 and size > 7):
                    for f in (0.36, 0.64):
                        b = k0 + (k1 - k0) * f
                        lo, hi = z0 + (c0 + c1) / 2, z1 + (c0 + c1) / 2
                        strap(geo, loft, [(lo + (hi - lo) * 0.2, b), (hi - (hi - lo) * 0.2, b)], size * 0.07, high + size * 0.05, style["code"], tone, base=0)


def _ember_fine(geo, loft, z, width, proud, emit):
    b = np.arange(loft.k * 6) / 6
    heat = 0.35 + 0.65 * finekit.ripple(len(b), 5) * (0.6 + 0.4 * finekit.ripple(len(b), 13))
    rings = []
    for f, high, k in ((-0.5, 0.0, 0.25), (-0.2, 0.8, 0.9), (0.15, 1.0, 1.0), (0.5, 0.1, 0.25)):
        a = np.full(len(b), z + width * f)
        _, n0 = loft.at(a, b - 0.03)
        _, n1 = loft.at(a, b + 0.03)
        start = len(geo.v)
        rings.append(geo.verts(loft.points(a, b) + unit(n0 + n1) * (proud * high)))
        geo.emit[start:] = list(emit * k * heat)
    isle = Geo.new_isle()
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, STRIP, isle)
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[-1], HIDDEN, isle)


def _drum_fine(geo, m, radius, half, code, rim, hub, bolts, light, back):
    r, h = radius, half
    glow = RUBBER if light is None else light
    for s in (1, -1):
        end = m if s > 0 else m @ rotate("y", 180)
        ribs = [(-0.01, r * 0.955), (h * 0.12, r * 0.955), (h * 0.15, r), (h * 0.34, r), (h * 0.37, r * 0.955), (h * 0.60, r * 0.955), (h * 0.63, r),
                (h * 0.82, r), (h * 0.87, r * 0.955)]
        if s < 0 and not back:  # this side lies against the body
            lathe(geo, [*ribs, (h * 0.87, 0)], end, 16, codes=[MACHINERY, rim, code, rim, MACHINERY, rim, code, rim, code], wear=[0, 0, 0.9, 0.9, 0,
                    0, 0.9, 0.9, 0.7, 0], cap=(False, False), tone=0.45)
            continue
        lathe(geo, [*ribs, (h * 0.87, r * 0.80), (h * 0.66, r * 0.775), (h * 0.66, r * 0.665), (h * 0.84, r * 0.65), (h * 0.97, r * 0.61),
                (h * 0.99, r * 0.34), (h * 0.90, r * 0.32), (h * 0.90, r * 0.25), (h * 1.06, r * 0.23), (h * 1.13, r * 0.18), (h * 1.13, r * 0.12),
                    (h * 1.08, 0)], end, 17, codes=[MACHINERY, rim, code, rim, MACHINERY, rim, code, rim, code, RUBBER, glow, RUBBER, rim, code,
                    RUBBER, RUBBER, hub, rim, hub, hub],
              wear=[0, 0, 0.9, 0.9, 0, 0, 0.9, 0.9, 0.7, 0.6, 0, 0, 0.7, 0.9, 0.6, 0, 0, 0.8, 1, 0.8, 0.2],
              emit=[0.75 if k in (10, 11) else 0 for k in range(21)], cap=(False, False), tone=0.45)  # fmt: skip
        for k in range(12):  # bridges over the groove: the fire shows between them
            slab(geo, (r * 0.085, r * 0.17, h * 0.2), end @ rotate("z", 30 * k + 8) @ matrix(vec(r * 0.72, 0, h * 0.76), vec(0, 1, 0), vec(1, 0, 0),
                    vec(0, 0, 1)), code)
        for count, at, size, z in ((12, 0.88, 0.034, 0.87), (bolts, 0.475, 0.052, 0.98)):
            for k in range(count):
                t = 2 * math.pi * (k + 0.5) / count
                stud(geo, end @ move(math.cos(t) * r * at, math.sin(t) * r * at, h * z) @ rotate("x", 90), r * size, BARE, True, 0.7)


def _gear_fine(geo, m, radius, width, teeth, code, inner, tone):
    """Teeth with crowned flanks and broken edges, on a rim with a recessed web."""
    isle, w, e = Geo.new_isle(), width / 2, width * 0.09
    shape = ((0.0, 0.885), (0.12, 0.915), (0.27, 1.0), (0.53, 1.0), (0.68, 0.915), (0.80, 0.885))
    t = np.array([2 * math.pi * (k + share) / teeth for k in range(teeth) for share, _ in shape])
    tooth = np.array([r for _ in range(teeth) for _, r in shape])
    rows = []
    if radius < width * 6 and teeth < 20:  # sprockets
        shape = shape[1:5]
        t = np.array([2 * math.pi * (k + share) / teeth for k in range(teeth) for share, _ in shape])
        tooth = np.array([r for _ in range(teeth) for _, r in shape])
    for f, base, z, wear in ((0, inner, -1.0, 0.3), (1, 0.0, -1.0, 0.9), (1, 0.0, 1.0, 0.9), (0, inner, 1.0, 0.3)) if len(shape) == 4 else ((0, inner,
            -0.62, 0.2), (0, 0.80, -0.62, 0), (0, 0.82, -1.0, 0.7), (1, -e / radius, -1.0, 0.8), (1, 0.0, -1 + e / w, 0.9), (1, 0.0, 1 - e / w, 0.9),
            (1, -e / radius, 1.0, 0.8),
                             (0, 0.82, 1.0, 0.7), (0, 0.80, 0.62, 0), (0, inner, 0.62, 0.2)):  # fmt: skip
        r = (tooth + base if f else np.full(len(t), base)) * radius
        local = np.stack([np.cos(t) * r, np.sin(t) * r, np.full(len(t), z * w)], -1)
        rows.append(geo.verts(local @ m[:3, :3].T + m[:3, 3], wear))
    for a, b in zip(rows, [*rows[1:], rows[0]]):
        geo.strip(a, b, code, isle, tone)


def _ram_fine(geo, p, q, radius, stroke, body, code):
    """Hydraulic cylinder with a gland, tie rods, a hose from port to port, and an eye at both ends."""
    p, q = vec(*p), vec(*q)
    d = q - p
    long, r = float(np.linalg.norm(d)), radius
    m = look(p, d, (0.3, 0.2, 1))
    s, big = long * stroke, r > 1.7
    lathe(geo, [(r * 0.6, r * 0.7), (r * 0.8, r * 1.2), (r * 1.5, r * 1.2), (r * 1.6, r), (s, r), (s + r * 0.05, r * 1.2), (s + r * 0.6, r * 1.2),
            (s + r * 0.7, r), (s + r * 1.15, r * 0.96), (s + r * 1.2, r * 0.6), (long - r * 0.9, r * 0.56),
                (long - r * 0.85, r * 0.8), (long - r * 0.5, r * 0.8)], m, 10 if big else 8,
          codes=[body, body, body, body, body, body, body, HOT, RUBBER, code, code, body], wear=[0, 0.9, 0.9, 0.1, 0.1, 0.9, 0.9, 0.3, 0.9, 0, 0.1,
          0.9, 0.9], tone=0.5)  # fmt: skip
    for k in range(4 if big else 0):
        t = math.pi / 4 + k * math.pi / 2
        slab(geo, (r * 0.2, r * 0.2, s - r * 0.8), m @ move(math.cos(t) * r * 1.08, math.sin(t) * r * 1.08, s * 0.5 + r * 0.7) @ rotate("z", 45), BARE)
    hose = big and [(m @ vec(*v, 1))[:3] for v in ((0, r * 0.9, r * 1.2), (0, r * 1.75, r * 1.3), (r * 0.3, r * 1.95, s * 0.5),
            (0, r * 1.75, s - r * 0.1), (0, r * 0.9, s + r * 0.3))]
    if hose:
        pipe(geo, hose, r * 0.17, 7, RUBBER, smooth=1)
    for end, k in ((p, 1.2), (q, 1.0)):
        pin = look(end, np.cross(d, (0.1, 0.2, 1)), d)
        lathe(geo, [(-r * 0.62, r * k * 0.86), (-r * 0.5, r * k), (r * 0.5, r * k), (r * 0.62, r * k * 0.86)], pin, 10 if big else 8, body,
                wear=[1, 0.8, 0.8, 1])
        lathe(geo, [(-r * 1.1, r * 0.42), (r * 1.1, r * 0.42)], pin, 8, code, wear=[1, 1])


def _hoop_fine(geo, m, radius, z, width, proud, emit, frame, light):
    r, w = radius + proud, width / 2
    section = [(z - w * 2.6, radius - 0.4), (z - w * 2.3, r), (z - w * 1.1, r), (z - w, r - proud * 0.12), (z - w, r - proud * 0.5),
            (z, r - proud * 0.42), (z + w, r - proud * 0.5), (z + w, r - proud * 0.12),
               (z + w * 1.1, r), (z + w * 2.3, r), (z + w * 2.6, radius - 0.4)]
    lathe(geo, section, m, 22, codes=[frame, frame, frame, RUBBER, light, light, RUBBER, frame, frame, frame], wear=[0, 0.9, 0.7, 0.9, 0, 0, 0, 0.9,
            0.7, 0.9, 0],
          emit=[0, 0, 0, 0, emit * 0.6, emit, emit * 0.6, 0, 0, 0, 0], cap=(False, False))  # fmt: skip
    count = int(np.clip(2 * math.pi * r / 5.5, 8, 26))
    for k in range(count):
        t = 360 * (k + 0.5) / count
        slab(geo, (width * 0.55, proud * 0.5, width * 1.5), m @ rotate("z", t) @ matrix(vec(r - proud * 0.2, 0, z), vec(0, 1, 0), vec(1, 0, 0),
                vec(0, 0, 1)), frame)
        for s in (1, -1):
            stud(geo, m @ rotate("z", t + 180 / count) @ move(r, 0, z + s * w * 1.65) @ rotate("z", -90), width * 0.24)


def rail(geo, points, up, high=2.2, posts=3.0, code=BARE):
    """Railing along a line: posts and two bars. It says how large everything around it is."""
    up = vec(*up)
    points = [vec(*p) for p in points]
    for y, r in ((1.0, 0.14), (0.55, 0.1)):
        pipe(geo, [p + up * high * y for p in points], r, 4, code)
    along = np.concatenate([[0], np.cumsum([np.linalg.norm(q - p) for p, q in zip(points, points[1:])])])
    count = max(2, round(along[-1] / posts) + 1)
    for s in np.linspace(0, along[-1], count):
        p = vec(*(np.interp(s, along, [q[k] for q in points]) for k in range(3)))
        pipe(geo, [p, p + up * high], 0.13, 4, code)


def ladder(geo, p, q, out, wide=1.5, code=BARE):
    """Ladder from p to q with a cage around it; `out` is the way the climber leans."""
    p, q = vec(*p), vec(*q)
    long = float(np.linalg.norm(q - p))
    m = look(p, q - p, out)
    for x in (-wide / 2, wide / 2):
        slab(geo, (0.16, 0.34, long), m @ move(x, 0, long / 2), code)
    for k in range(int(long / 1.3)):
        slab(geo, (wide, 0.14, 0.14), m @ move(0, 0, 0.7 + 1.3 * k), code)
    for k in range(int(long / 5.0)):
        z = 3.5 + 5.0 * k
        pipe(geo, [(m @ vec(wide * 0.75 * math.sin(a) * 1.15, 0.2 + wide * 0.95 * (1 - math.cos(a)) * 0.8, z, 1))[:3] for a in np.linspace(-2.3, 2.3,
                9) + math.pi], 0.1, 4, code)


def lamp(geo, p, out, r, code=LAMP, emit=0.8):
    """Small light behind wires, for walkways."""
    m = look(p, out, (0.2, 0.3, 0.9))
    lathe(geo, [(-r * 0.6, r * 0.7), (0, r * 1.2), (r * 0.3, r * 1.2), (r * 0.35, r * 0.8)], m, 8, SECONDARY, wear=[0, 0.8, 0.8, 0], cap=(False, False))
    lathe(geo, [(r * 0.2, r * 0.8), (r * 1.0, r * 0.62), (r * 1.3, 0)], m, 8, code, emit=[emit * 0.6, emit, emit], cap=(False, False))
    for k in range(2):
        pipe(geo, [(m @ rotate("z", 90 * k) @ vec(math.sin(a) * r * 0.95, 0, r * 0.2 + math.cos(a) * r * 1.25, 1))[:3] for a in np.linspace(-1.5, 1.5,
                7)], r * 0.07, 4, BARE)


def _gantry_fine(geo, a, b, width, up, tall, lamps, code):
    a, b = vec(*a), vec(*b)
    m = look((a + b) / 2, b - a, up)
    long = float(np.linalg.norm(b - a))
    at = lambda x, y, z: (m @ vec(x, y, z, 1))[:3]  # noqa: E731
    for s in (1, -1):  # beams, and lattice under them
        slab(geo, (0.5, 0.9, long), m @ move(s * width * 0.5, 0, 0), code)
        pipe(geo, [at(s * width * 0.5, -width * 0.4, -long / 2), at(s * width * 0.5, -width * 0.4, long / 2)], 0.2, 4, code)
        bays = max(2, round(long / 4))
        for k in range(bays):
            z0, z1 = (-long / 2 + long * (k + f) / bays for f in ((0, 1) if k % 2 else (1, 0)))
            pipe(geo, [at(s * width * 0.5, 0, z0), at(s * width * 0.5, -width * 0.4, z1)], 0.16, 4, code)
        rail(geo, [at(s * width * 0.5, 0.4, z) for z in np.linspace(-long / 2, long / 2, 3)], m[:3, 1], tall * 1.3)
    for k in range(int(long / 0.9)):  # grating
        slab(geo, (width, 0.18, 0.4), m @ move(0, 0.3, -long / 2 + 0.9 * (k + 0.5)), BARE)
    for k in range(lamps):
        z = (k + 0.5) / lamps * long - long / 2
        lamp(geo, at((-1) ** k * width * 0.5, tall * 1.45, z), m[:3, 1], 0.42)


def balcony(geo, m, radius, z, wide=2.6, arc=(0, 360), lamps=3):
    """Walkway round a stack, with brackets under it."""
    steps = max(6, int((arc[1] - arc[0]) / 15))
    turn = np.radians(np.linspace(*arc, steps + 1))
    ring = lambda r, y: [(m @ vec(math.cos(t) * r, math.sin(t) * r, z + y, 1))[:3] for t in turn]  # noqa: E731
    isle = Geo.new_isle()
    rows = [geo.verts(ring(r, y), w) for r, y, w in ((radius * 0.95, -0.2, 0), (radius + wide, -0.2, 0.6), (radius + wide, 0.35, 0.9),
            (radius * 0.95, 0.35, 0.1))]
    for a, b in zip(rows, [*rows[1:], rows[0]]):
        geo.strip(a, b, SECONDARY, isle, closed=False)
    geo.face([r[0] for r in rows], SECONDARY, isle)
    geo.face([r[-1] for r in rows], SECONDARY, isle)
    rail(geo, ring(radius + wide * 0.93, 0.3), m[:3, 2], 2.4)
    for t in turn[:: 2]:
        d = vec(math.cos(t), math.sin(t), 0)
        pipe(geo, [(m @ np.append(d * r + (0, 0, z + y), 1))[:3] for r, y in ((radius * 0.97, -wide * 1.1), (radius + wide * 0.9, -0.2))], 0.22, 4, SECONDARY)
    for k in range(lamps):
        t = turn[int((k + 0.5) / lamps * steps)]
        lamp(geo, (m @ vec(math.cos(t) * (radius + wide * 0.93), math.sin(t) * (radius + wide * 0.93), z + 2.8, 1))[:3], m[:3, 2], 0.4)


def _chimney_fine(geo, m, long, r, bands, mouth, flare):
    """Riveted rings, each a little narrower, blued by the heat; a crown with a lip, fire in it."""
    points, codes, wear = [(0, r * 1.18), (long * 0.012, r * 1.22), (long * 0.03, r * 1.22), (long * 0.035, r * 1.05)], [SECONDARY] * 4, [0, 0.8, 0.8, 0]
    rows = []
    for i in range(bands):
        z0, z1 = long * (0.04 + 0.86 * i / bands), long * (0.04 + 0.86 * (i + 1) / bands)
        k = 1 - 0.10 * i / bands
        e = long * 0.003
        points += [(z0, r * k * 0.985), ((z0 + z1) / 2, r * (k - 0.01) * 0.975), (z1 - long * 0.03, r * (k - 0.02) * 0.965), (z1 - long * 0.03 + e,
                r * k * 1.045), (z1 - e, r * k * 1.045), (z1, r * k * 1.02)]
        paint = (PRIMARY, HOT)[i % 2] if i < bands - 1 else HOT
        codes += [paint, paint, SECONDARY, SECONDARY, SECONDARY, SECONDARY]
        wear += [0, 0, 0.1, 0.9, 0.9, 0.5]
        rows.append((z1 - long * 0.0145, r * k * 1.045))
    codes.pop()
    rim = r * flare
    points += [(long * 0.912, r * 0.90), (long * 0.93, r * 0.94), (long * 0.955, rim * 0.95), (long * 0.965, rim), (long * 0.992, rim * 1.01),
            (long, rim * 0.97), (long, rim * 0.86), (long * 0.985, rim * 0.80), (long * 0.93, r * 0.76)]
    codes += [SECONDARY, HOT, HOT, HOT, SECONDARY, BARE, SECONDARY, HOT, HOT]
    wear += [0, 0.1, 0.5, 0.9, 0.9, 1, 0.8, 0.5, 0]
    lathe(geo, points, m, 20, codes=codes, wear=wear, cap=(False, False), tone=0.55)
    molten(geo, m @ move(0, 0, long * 0.935), r * 0.79, DICE, 14, mouth, 3, 0.3)
    for z, at in rows:
        for k in range(16):
            stud(geo, m @ rotate("z", 22.5 * k) @ move(at, 0, z) @ rotate("z", -90), r * 0.042)
    scab(geo, m @ move(0, 0, long + r * 0.02), rim * 0.93, r * 0.13, r * 0.10, DICE, 0.7, 30)
    for k in range(10):  # brackets that carry the crown
        slab(geo, (r * 0.09, r * 0.34, r * 0.5), m @ rotate("z", 36 * k) @ matrix(vec(r * 1.0, 0, long * 0.94), vec(0, 1, 0), unit(vec(1, 0, -0.25)),
                unit(vec(0.25, 0, 1))), SECONDARY)
    for k in range(6):  # stays that run up the outside
        t = 60 * k + 30
        slab(geo, (r * 0.09, r * 0.13, long * 0.86), m @ rotate("z", t) @ matrix(vec(r * 1.0, 0, long * 0.47), vec(0, 1, 0), vec(1, 0, 0),
                vec(0, 0, 1)), SECONDARY)


def _molten_fine(geo, m, radius, sides, emit, floes, squash):
    """Liquid metal under a skin that breaks up towards the middle: the slabs glow at their edges."""
    turn = np.arange(sides) * 2 * math.pi / sides
    isle = Geo.new_isle()
    rings = [geo.verts(np.stack([np.cos(turn) * radius * squash[0], np.sin(turn) * radius * squash[1], np.full(sides, -0.12 * radius)], -1) @ m[:3,
            :3].T + m[:3, 3])]
    for k in (1.0, 0.86, 0.7, 0.52, 0.34, 0.16):
        wave = 0.5 + 0.5 * np.sin(turn * 3 + k * 9) * np.cos(turn * 2 - k * 14)
        local = np.stack([np.cos(turn) * k * radius * squash[0], np.sin(turn) * k * radius * squash[1], (wave - 0.5) * 0.035 * radius * (k < 0.95)], -1)
        start = len(geo.v)
        rings.append(geo.verts(local @ m[:3, :3].T + m[:3, 3]))
        geo.emit[start:] = list(np.clip(emit * (1.12 - 0.62 * k) * (0.62 + 0.5 * wave), 0.05, 1))
    for a, b in zip(rings, rings[1:]):
        geo.strip(a, b, ENGINE, isle)
    geo.face(rings[-1], ENGINE, isle)
    geo.face(rings[0], HIDDEN, isle)
    face = Plane(m @ rotate("x", 90))
    circle = [(math.sin(t) * radius * 0.98 * squash[1], math.cos(t) * radius * 0.98 * squash[0]) for t in turn[:: max(1, sides // 14)]]
    for cell in shatter(circle, max(8, floes * 3), DICE):
        far = np.linalg.norm(np.mean(cell, 0) / (radius * vec(squash[1], squash[0])))
        if far < DICE.uniform(0.15, 0.7):
            continue
        thick = radius * float(DICE.uniform(0.03, 0.05))
        e = radius * 0.02
        _, tile = plate(geo, face, soften(face, cell, radius * 0.1, 3), [(e, -thick * 2, 0.95), (e, thick * 0.4, 0.7), (e * 1.6, thick, 0.4),
                (e * 1.6 + radius * 0.05, thick * 1.15, 0.12)], SHELL, tone=float(DICE.uniform(0.2, 0.7)))
        Geo.painted.add(tile)


def _claw_fine(geo, points, sizes, tip, code, up):
    """Finger of cast members with a pin and cheeks at each knuckle, a pad below and a worn nail."""
    for i, (p, q) in enumerate(zip(points, points[1:])):
        (w, h), (w1, h1), last = sizes[i], sizes[i + 1], i == len(points) - 2
        c = min(w, h) * 0.4
        shape = [(0, w, h, h, c), (0.5, w * 0.72 + w1 * 0.36, h * 0.8 + h1 * 0.32, h * 0.6 + h1 * 0.42, c * 0.9), (1, w1, h1, h1, min(w1, h1) * 0.4)]
        loft, long = limb(p, q, shape, up)
        member(geo, loft, tip if last else code, 0.5, w * 0.12, stations=3)
        if last:
            for k in range(2):  # ridges on the nail
                strap(geo, loft, [(long * 0.12, 7.32 + 0.36 * k), (long * 0.72, 7.4 + 0.2 * k)], w * 0.2, w * 0.1, BARE, base=-0.3)
            continue
        if i == 0:
            casting(geo, loft, [(long * 0.14, 6.7), (long * 0.14, 8.3), (long * 0.80, 8.3), (long * 0.80, 6.7)], w * 0.2, PRIMARY, 0.55,
                    radius=w * 0.4, edge=w * 0.08, border=w * 0.2, sink=w * 0.05, dome=w * 0.1, da=long * 0.3, db=1 / 3,
                    rivet=w * 0.07, spacing=w * 0.8, edges=(1, 3))  # fmt: skip
        pin = look(q, loft.m[:3, 0], up)
        lathe(geo, [(-w1 * 1.3, 0), (-w1 * 1.3, h1 * 0.38), (-w1 * 1.15, h1 * 0.5), (-w1 * 1.10, h1 * 0.98), (-w1 * 0.6, h1 * 1.1),
                (-w1 * 0.5, h1 * 0.98), (w1 * 0.5, h1 * 0.98), (w1 * 0.6, h1 * 1.1),
                    (w1 * 1.10, h1 * 0.98), (w1 * 1.15, h1 * 0.5), (w1 * 1.3, h1 * 0.38), (w1 * 1.3, 0)], pin, 15,
              codes=[BARE, BARE, SECONDARY, SECONDARY, SECONDARY, HOT, SECONDARY, SECONDARY, SECONDARY, BARE, BARE], wear=[1, 1, 0, 0.8, 0.9, 0, 0,
              0.9, 0.8, 0, 1, 1], cap=(False, False))  # fmt: skip


def _crust_fine(geo, surface, outline, seeds, rng, thick, bed, gap, bevel, emit, codes, rough):
    """Fragments with broken edges and a skin like cooled lava. The glow in the cracks is not even."""
    s = metres(surface, *np.mean(np.array(outline, float), 0))
    da, db = 7.0 / s[0], 7.0 / s[1]
    start = len(geo.v)
    plate(geo, surface, outline, [(0, bed, 0), (0, -0.25, 0.5), (0.25, 0.0, 0.6)], SHELL, fill_code=STRIP, emit=emit, da=da, db=db, tone=0.2)
    k0, k1, k2 = (DICE.normal(0, 0.11, 3) for _ in range(3))
    for i in range(start, len(geo.v)):
        if geo.emit[i]:
            p = geo.v[i]
            geo.emit[i] *= 0.62 + 0.42 * math.sin(p @ k0 + 1) * math.sin(p @ k1) + 0.2 * math.sin(p @ k2 * 2)
    turn = DICE.normal(0, 1, (4, 2)) * np.array([0.42, 0.42]) * s

    def skin_of(a, b):
        return 0.16 * thick * sum(np.sin(a * u + b * v + i) for i, (u, v) in enumerate(turn))

    for cell in shatter(outline, seeds, rng):
        cell, ragged = np.array(cell), []
        for i, p in enumerate(cell):
            q = cell[(i + 1) % len(cell)]
            d = (q - p) * s
            long = np.linalg.norm(d)
            across = np.array([-d[1], d[0]]) / max(long, 1e-9) / s
            count = max(1, int(long / 3.2))
            for k in range(count):
                f = (k + (DICE.uniform(-0.28, 0.28) if k else 0)) / count
                ragged.append(p + (q - p) * f + across * (DICE.uniform(-0.34, 0.34) if k else 0))
        high = thick * float(rng.uniform(1 - rough, 1 + rough * 0.4))
        g, e = gap * 1.05, bevel
        rings = [(g, -0.3, 0), (g, high - e, 0.55), (g * 1.05 + e * 0.35, high - e * 0.3, 0.8), (g * 1.05 + e, high, 0.7),
                (g * 1.05 + e * 2.2, high * 1.04, 0)]
        low, far = cell.min(0), cell.max(0)
        middle, half = (low + far) / 2, (far - low) / 2
        swell = float(DICE.uniform(0.3, 0.9))
        tilt = DICE.normal(0, 0.28, 2)

        def lift(a, b, middle=middle, half=half, swell=swell, tilt=tilt):
            u, v = (a - middle[0]) / half[0], (b - middle[1]) / half[1]
            return skin_of(a, b) + swell * np.clip(1 - u * u, 0, 1) * np.clip(1 - v * v, 0, 1) + u * tilt[0] + v * tilt[1]

        plate(geo, surface, soften(surface, ragged, 0.7, 2), rings, codes[int(rng.integers(len(codes)))], da=da * 0.8, db=db * 0.8,
                tone=float(np.clip(rng.normal(0.45, 0.2), 0, 1)), lift=lift)


def loophole(geo, surface, a, b, size, lift, code=LAMP, emit=0.5):
    """Peephole in cast iron: a round frame with a hood, bars, and light far behind them."""
    m = surface.frame(a, b, lift) @ UPRIGHT
    r = size * 0.62
    tall = (1.0, 1.35)
    lathe(geo, [(-r * 0.8, r * 1.65), (r * 0.25, r * 1.6), (r * 0.5, r * 1.42), (r * 0.5, r * 1.1), (r * 0.3, r)], m, 10, codes=[SECONDARY, SECONDARY,
            BARE, RUBBER], wear=[0, 0.5, 0.9, 0.8, 0], cap=(False, False), squash=tall)
    lathe(geo, [(-r * 0.1, r * 1.05), (0, r * 0.6), (0, 0)], m, 10, code, emit=[emit * 0.4, emit * 0.8, emit], cap=(False, False), squash=tall)
    slab(geo, (r * 0.2, r * 2.6, r * 0.2), m @ move(0, 0, r * 0.38), SECONDARY)
    slab(geo, (r * 2.0, r * 0.2, r * 0.2), m @ move(0, 0, r * 0.34), SECONDARY)


def block(geo, size, m, radius=1.0, code=SECONDARY, tone=0.5, bevel=None, panel=0.0, metal=BARE, rivet=None):
    """Cast box with round corners, y up. With `panel` a raised lid with bolts lies on its top."""
    x, y, z = size
    bevel = min(size) * 0.09 if bevel is None else bevel
    flat = Plane(np.eye(4))
    outline = lambda k: [tuple(p) for p in soften(flat, [(-z / 2 + k, -x / 2 + k), (z / 2 - k, -x / 2 + k), (z / 2 - k, x / 2 - k),
            (-z / 2 + k, x / 2 - k)], radius, 3)]  # noqa: E731
    prism(geo, outline(0), y, m, bevel, code, tone=tone)
    if not panel:
        return
    k = min(x, z) * 0.14
    r = min(x, z) * 0.045 if rivet is None else rivet
    prism(geo, outline(k), panel, m @ move(0, y / 2 + panel * 0.45, 0), panel * 0.4, code, tone=min(1, tone + 0.15))
    for i, j in ((1, 1), (1, -1), (-1, -1), (-1, 1)):
        stud(geo, m @ move(i * (x / 2 - k * 1.75), y / 2 + panel, j * (z / 2 - k * 1.75)), r, metal, True)


def tank(geo, m, radius, long, code=PRIMARY, bands=(0.25, 0.75), tone=0.45, dome=0.42, metal=BARE):
    """Pressure vessel along the z axis of `m`: domed ends with a riveted flange, bands with buckles,
    a manhole, a valve and a gauge."""
    r = radius
    arc = np.radians([0, 25, 48, 66, 80])
    low = [(r * dome * (1 - math.sin(x)) , r * math.cos(x) * 0.985) for x in arc[::-1]]
    points = [*low, (r * dome + 0.1, r * 1.07), (r * dome + r * 0.10, r * 1.07), (r * dome + r * 0.11, r), (long / 2, r * 1.005),
            (long - r * dome - r * 0.11, r), (long - r * dome - r * 0.10, r * 1.07), (long - r * dome - 0.1, r * 1.07)]
    points += [(long - z, x) for z, x in low[::-1]]
    count = len(points) - 1
    codes = [SECONDARY] * 5 + [SECONDARY, SECONDARY, code, code, SECONDARY, SECONDARY] + [SECONDARY] * (count - 11)
    lathe(geo, points, m, 24, codes=codes, wear=[0.9 if abs(x - r * 1.07) < 1e-6 else 0.1 for _, x in points], tone=tone)
    for z, s in ((r * dome + r * 0.10, 1), (long - r * dome - r * 0.10, -1)):
        for k in range(22):
            t = 2 * math.pi * k / 22
            stud(geo, m @ move(math.cos(t) * r * 1.035, math.sin(t) * r * 1.035, z) @ rotate("x", 90 * s), r * 0.028)
    for f in bands:
        z = long * f
        lathe(geo, [(z - r * 0.09, r * 0.99), (z - r * 0.08, r * 1.03), (z + r * 0.08, r * 1.03), (z + r * 0.09, r * 0.99)], m, 24, SECONDARY,
                wear=[0, 0.8, 0.8, 0], cap=(False, False))
        for t in (70, 250):
            lug = m @ rotate("z", t) @ matrix(vec(r * 1.05, 0, z), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1))
            for x in (-0.07, 0.07):
                block(geo, (r * 0.05, r * 0.16, r * 0.17), lug @ move(r * x, r * 0.03, 0), r * 0.05, SECONDARY)
            lathe(geo, [(-r * 0.15, r * 0.022), (r * 0.15, r * 0.022)], lug @ move(0, r * 0.05, 0) @ rotate("y", 90), 7, metal)
    lid = m @ rotate("z", 160) @ matrix(vec(r * 0.99, 0, long * 0.5), vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1))
    lathe(geo, [(-r * 0.05, r * 0.36), (r * 0.08, r * 0.35), (r * 0.09, r * 0.42), (r * 0.15, r * 0.42), (r * 0.16, r * 0.3), (r * 0.2, r * 0.18),
            (r * 0.21, 0)], lid @ UPRIGHT, 16, SECONDARY, wear=[0, 0.2, 0.7, 0.9, 0.2, 0.2, 0], cap=(False, False), tone=0.6)
    for k in range(8):
        stud(geo, lid @ rotate("y", 45 * k) @ move(r * 0.36, r * 0.15, 0), r * 0.03, metal, True)


def beam(geo, p, q, w, h, up=(0, 0, 1), code=SECONDARY, plates=0.0, tone=0.5):
    """Rolled beam from p to q: two flanges and a web, stiffened every `plates` metres."""
    p, q = vec(*p), vec(*q)
    long = float(np.linalg.norm(q - p))
    m = look(p, q - p, up) @ move(0, 0, long / 2)
    t = min(w, h) * 0.16
    for y in (-h / 2 + t / 2, h / 2 - t / 2):
        box(geo, (w, t, long), m @ move(0, y, 0), t * 0.3, code, tone=tone)
    slab(geo, (t * 0.8, h - t, long), m, code, tone)
    if plates:
        count = max(1, round(long / plates))
        for k in range(count):
            slab(geo, (w * 0.92, h - t * 2, t * 0.8), m @ move(0, 0, (k + 0.5) / count * long - long / 2), code, tone)
