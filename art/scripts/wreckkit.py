"""The old human fleet, a hundred years dead: building blocks of the Iron Graveyard, on top of shipkit.

Bleached plates over dark frames. Where a plate is gone the frames stand open, where one is torn
its edge is ragged and curls up, and what still flies is held together by things that do not belong
there: patches of other ships, wire, sinew, and a violet light that nobody has explained.
"""

import math

import numpy as np
from alienkit import Sweep, core
from shipkit import (
    BARE, ENGINE, FOIL, HEART, HIDDEN, HOT, MACHINERY, PRIMARY, RUBBER, SECONDARY, SINEW, STRIP, Geo, Surface, Tube, box, lathe, look,
    matrix, move, pipe, plate, rotate, slab, unit, vec,
)  # fmt: skip


def shade(rng, middle=0.5, spread=0.2):
    return float(np.clip(rng.normal(middle, spread), 0, 1))


# --- plates that have seen a war ------------------------------------------------------------


def tear(polygon, edges, rng):
    """Outline with ragged edges. `edges` maps the edge that starts at a corner to (teeth, da, db):
    how often it breaks and how far that eats into the plate, in the units of the surface. Metal
    rips along seams: long steps, some deep, with splinters between them, never an even zigzag."""
    out = []
    count = len(polygon)
    for i, p in enumerate(polygon):
        p, q = np.array(p, float), np.array(polygon[(i + 1) % count], float)
        if i not in edges:
            out.append(tuple(p))
            continue
        teeth, da, db = edges[i]
        way = np.array([da, db])
        widths = rng.uniform(0.35, 1.7, teeth)
        ends = np.concatenate([[0], np.cumsum(widths) / widths.sum()])
        level = float(rng.uniform(0.0, 0.35))
        for k in range(teeth):
            t0, t1 = ends[k], ends[k + 1]
            out.append(tuple(p + (q - p) * t0 + way * level))
            span = t1 - t0
            if rng.random() < 0.6:  # a splinter that stands out or a short crack that runs in
                spot = t0 + span * float(rng.uniform(0.3, 0.6))
                out.append(tuple(p + (q - p) * spot + way * float(np.clip(level + rng.uniform(-0.3, 0.45), 0, 1))))
            out.append(tuple(p + (q - p) * (t1 - span * float(rng.uniform(0.04, 0.2))) + way * float(np.clip(level + rng.uniform(-0.12, 0.12), 0, 1))))
            level = float(rng.uniform(0.55, 1.0)) if level < 0.5 else float(rng.uniform(0.0, 0.45))
    return out


class Detail:
    """`coarse` leaves out the bevels of plates, for things that nobody sees from close by."""

    coarse = False


def sheet(height, root, bevel=0.02, gap=0.02):
    """Section of a fleet plate: thick enough to hide that there is nothing under it."""
    if Detail.coarse:
        return [(gap, root, 0.0), (gap, height, 1.0)]
    return [(gap, root, 0.0), (gap, height - bevel, 0.75), (gap + bevel, height, 1.0)]


def armour(geo, loft, seams, facets, pick, rng, inset=0.24, height=0.07, gap=0.03, bevel=0.022, da=1.3, db=None, frames=True,
           frame=(0.16, 0.14), core_code=MACHINERY, ends=None):  # fmt: skip
    """Skin, frames and plates of a body. A seam lists the z of the cut at each feature line of the
    right side. `pick(bay, facet)` gives a code, None for a plate that is gone, or a dict with
    `code` and optional `tear` (edges as in `tear`: 0 front, 1 and 3 the sides, 2 back), `curl`
    (metres by which the back edge stands up), `height`, `tone`, `split` (plates across)."""
    half = loft.k // 2

    def fold(k):
        return k if k < half else loft.k - 1 - k

    z0, z1 = ends or (min(seams[-1]), max(seams[0]))
    steps = max(4, int((z1 - z0) / da))
    zs = np.linspace(z0, z1, steps + 1)
    bs = np.arange(loft.k, dtype=float)
    isle = Geo.new_isle()
    rings = []
    for z in zs:
        a = np.full(len(bs), z)
        _, n0 = loft.at(a, bs - 0.03)
        _, n1 = loft.at(a, bs + 0.03)
        rings.append(geo.verts(loft.points(a, bs) - unit(n0 + n1) * inset))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, core_code, isle, 0.4)
    geo.face(rings[0], core_code, isle)
    geo.face(rings[-1], core_code, isle)

    for bay in range(len(seams) - 1):
        front, back = seams[bay], seams[bay + 1]
        for facet in facets:
            style = pick(bay, facet)
            if style is None:
                if frames:
                    ribs(geo, loft, front, back, facet, fold, inset, frame)
                continue
            style = style if isinstance(style, dict) else {"code": style}
            k, j = facet % loft.k, (facet + 1) % loft.k
            split = style.get("split", 1)
            for s in range(split):
                s0, s1 = s / split, (s + 1) / split
                f = [front[fold(k)] * (1 - s_) + front[fold(j)] * s_ for s_ in (s0, s1)]
                r = [back[fold(k)] * (1 - s_) + back[fold(j)] * s_ for s_ in (s0, s1)]
                outline = [(f[0], facet + s0), (f[1], facet + s1), (r[1], facet + s1), (r[0], facet + s0)]
                torn = style.get("tear")
                if torn:
                    outline = tear(outline, torn, rng)
                tall = style.get("height", height) * float(rng.uniform(0.8, 1.3))
                curl = style.get("curl", 0.0)
                lift = None
                if curl:
                    a0, a1 = max(f), min(r)
                    lift = lambda a, _b, a0=a0, a1=a1, curl=curl: curl * np.clip((a0 - a) / (a0 - a1) * 1.4 - 0.4, 0, 1) ** 2  # noqa: E731
                plate(geo, loft, outline, sheet(tall, -inset * 1.05, bevel, gap), style["code"], da=da if not torn else None, db=db,
                      tone=style.get("tone", shade(rng)), lift=lift, fill_code=style.get("fill"), emit=style.get("emit", 0.0))  # fmt: skip


def ribs(geo, loft, front, back, facet, fold, inset, frame):
    """What stands open where a plate is gone: frames across, a stringer along."""
    wide, deep = frame
    a0, a1 = min(front[fold(facet % loft.k)], front[fold((facet + 1) % loft.k)]), max(back[fold(facet % loft.k)], back[fold((facet + 1) % loft.k)])
    long = a0 - a1
    count = max(2, round(long / (wide * 7)))
    for i in range(count + 1):
        z = a0 - 0.02 - (long - 0.04) * i / count
        bs = np.linspace(facet + 0.02, facet + 0.98, 3)
        girder(geo, *loft.at(np.full(3, z), bs), wide, deep, inset * 0.45, SECONDARY)
    zs = np.linspace(a0, a1, 3)
    for b in (0.34, 0.68):
        girder(geo, *loft.at(zs, np.full(3, facet + b)), wide * 0.6, deep * 0.7, inset * 0.62, BARE)


def bed(geo, surface, outline, depth=0.2, emit=0.6, code=HEART, da=0.8, db=0.5):
    """The violet light deep behind open frames."""
    plate(geo, surface, outline, [(0, -depth - 0.03, 0), (0.02, -depth, 0)], MACHINERY, fill_code=code, emit=emit, da=da, db=db)


def girder(geo, points, normals, wide, deep, inset=0.0, code=SECONDARY, tone=0.45):
    """Rectangular bar along points on a surface; its outer face lies `inset` below them."""
    points = np.asarray(points, float)
    along = unit(np.gradient(points, axis=0))
    side = unit(np.cross(normals, along))
    isle = Geo.new_isle()
    rings = []
    for p, n, s in zip(points, normals, side):
        rings.append(geo.verts([p - n * (inset + (deep if low else 0)) + s * wide / 2 * w for low, w in ((0, -1), (0, 1), (1, 1), (1, -1))], 0.55))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, code, isle, tone)
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[-1], code, isle, tone)


def on(surface, a, b, spots, turn=0.0):
    """Corners given in metres around a point of a surface (x along b, y along a), as parameters."""
    e = surface.eps
    here = surface.points(np.array([a]), np.array([b]))[0]
    ma = np.linalg.norm(surface.points(np.array([a + e[0]]), np.array([b]))[0] - here) / e[0]
    mb = np.linalg.norm(surface.points(np.array([a]), np.array([b + e[1]]))[0] - here) / e[1]
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    return [(a + (x * s + y * c) / ma, b + (x * c - y * s) / mb) for x, y in spots]


def patch(geo, surface, a, b, wide, long, turn, code, rng, height=0.12, root=-0.05, rivets=3, ragged=True, da=None, db=None, size=0.045):
    """Plate of another ship, riveted over whatever was there."""
    w, h = wide / 2, long / 2
    corners = [(-w, h), (w, h * 0.92), (w * 0.94, -h), (-w * 0.9, -h * 0.95)]
    if ragged:
        corners = [(x * float(rng.uniform(0.86, 1.06)), y * float(rng.uniform(0.86, 1.06))) for x, y in corners]
    outline = on(surface, a, b, corners, turn)
    plate(geo, surface, outline, [(0, root, 0), (0, height - 0.02, 0.8), (0.02, height, 1.0), (0.08, height, 0)], code, tone=shade(rng), da=da, db=db)
    for i in range(rivets):
        t = (i + 0.5) / rivets
        for x, y in ((-w * 0.8, h * (1 - 2 * t) * 0.86), (w * 0.8, h * (1 - 2 * t) * 0.86)):
            (pa, pb), = on(surface, a, b, [(x, y)], turn)
            rivet(geo, surface.frame(pa, pb, height), size)


def rivet(geo, m, radius):
    lathe(geo, [(-0.02, radius * 1.1), (radius * 0.7, radius * 0.6)], m @ rotate("x", -90), 4, BARE, wear=[0.8, 1], cap=(False, True))


# --- what holds it together -----------------------------------------------------------------


def sinew(geo, path, radius, rng, count=7, steps=None, lumps=0.22, ends=(0.8, 0.7), code=SINEW):
    """Living rope: thicker here, thinner there, spread at both ends where it has grown on."""
    n = len(path)
    stations = []
    for i, p in enumerate(path):
        k = 1 + float(rng.uniform(-lumps, lumps))
        if i == 0:
            k = 1 + ends[0]
        elif i == n - 1:
            k = 1 + ends[1]
        stations.append((p, radius * k, radius * k * 0.86))
    d = vec(*path[-1]) - vec(*path[0])
    up = (0, 1, 0) if abs(unit(d)[1]) < 0.8 else (1, 0, 0)
    sweep = Sweep(stations, up=up, keel=1.0)
    core(geo, sweep, count, steps or (n - 1) * 2 + 2, 1.0, code)
    return sweep


def vein(geo, sweep, b, a0=0.08, a1=0.92, width=0.06, emit=0.7, steps=9, lift=0.02):
    """Thread of the violet light along a rope: it gathers in places and nearly dies between them."""
    isle = Geo.new_isle()
    steps = steps * 2 - 1
    ts = np.linspace(a0, a1, steps)
    p, n = sweep.at(ts, np.full(steps, b))
    along = unit(np.gradient(p, axis=0))
    side = np.cross(n, along)
    phase = float(np.sum(p[0]) * 3.1)
    beads = 0.5 + 0.5 * np.sin(ts * 17 + phase) * np.cos(ts * 7.3 + phase * 1.7)
    half = (width / 2 * (0.45 + 0.75 * beads) * (1 - 0.9 * np.abs(np.linspace(-1, 1, steps)) ** 3))[:, None]
    light = emit * (0.10 + 0.90 * beads**1.5)
    rows = [[geo.vert(q, 0, e * k) for q, e in zip(row, light)] for row, k in ((p - side * half + n * lift * 0.2, 0.4), (p + n * (lift + width * 0.2), 1.0), (p + side * half + n * lift * 0.2, 0.4))]
    for one, two in zip(rows, rows[1:]):
        for i in range(steps - 1):
            q = (one[i], one[i + 1], two[i + 1], two[i])
            c = np.cross(geo.v[q[1]] - geo.v[q[0]], geo.v[q[2]] - geo.v[q[0]])
            if np.dot(c, n[i]) > 0:  # game space is left-handed, see shipkit.decal
                q = q[::-1]
            geo.face(q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


def lashing(geo, m, radius, z0, z1, turns, thick, code=RUBBER, sides=4, per_turn=11, squash=(1, 1), rng=None):
    """Wire or sinew wound around a joint. The z axis of `m` runs along the joint."""
    count = int(turns * per_turn) + 1
    path = []
    for i in range(count):
        t = i / (count - 1)
        angle = 2 * math.pi * turns * t
        z = z0 + (z1 - z0) * t
        if rng is not None:
            z += float(rng.normal(0, thick * 0.5))
        r = (radius(z) if callable(radius) else radius) + thick * 0.6
        path.append((m @ np.array([math.cos(angle) * r * squash[0], math.sin(angle) * r * squash[1], z, 1]))[:3])
    pipe(geo, path, thick, sides, code)


def strap(geo, loft, z, wide, b0, b1, height=0.13, code=BARE, slant=0.0, db=0.5):
    """Steel band laid around a body, over everything else, with a buckle in the middle."""
    count = max(2, round((b1 - b0) / db))
    up = [(z + wide / 2 + slant * (i / count - 0.5), b0 + (b1 - b0) * i / count) for i in range(count + 1)]
    down = [(a - wide, b) for a, b in reversed(up)]
    plate(geo, loft, up + down, [(0, -0.2, 0), (0, height - 0.02, 0.8), (0.02, height, 1)], code, db=db, tone=0.4)
    middle = loft.frame(z, (b0 + b1) / 2 + 0.31, height)
    box(geo, (wide * 1.5, 0.12, wide * 1.35), middle, 0.025, SECONDARY)
    rivet(geo, middle @ move(0, 0.06, 0), wide * 0.28)


def stump(geo, at, outward, up, rng, size=(1.6, 0.5), length=0.9, spars=3, light=True):
    """Torn root of a limb: a ripped collar, broken spars, wires that end in the open, and between
    them what is left of the light that held it."""
    m = look(at, outward, up)
    w, h = size
    for i in range(spars):
        x = (i / max(spars - 1, 1) - 0.5) * w * 1.7
        long = length * float(rng.uniform(0.45, 1.2))
        spar = m @ move(x, float(rng.uniform(-0.1, 0.1)) * h, long / 2) @ rotate("x", float(rng.uniform(-9, 9))) @ rotate("y", float(rng.uniform(-9, 9)))
        slab(geo, (0.11 * w, h * 0.9, long), spar, BARE, 0.25)
        slab(geo, (0.17 * w, h * 0.16, long * 0.9), spar @ move(0, h * 0.44, -long * 0.05), SECONDARY)
        slab(geo, (0.17 * w, h * 0.16, long * 0.8), spar @ move(0, -h * 0.44, -long * 0.1), SECONDARY)
    # The skin around it ends in rags that point outwards
    for i in range(12):
        t = 2 * math.pi * (i + float(rng.uniform(-0.2, 0.2))) / 12
        c, s = math.cos(t), math.sin(t)
        k = (abs(c) ** 4 + abs(s) ** 4) ** -0.25
        foot = m @ matrix(vec(c * k * w * 1.05, s * k * h * 1.1, 0), unit(vec(-s * h, c * w, 0)), vec(0, 0, 1), unit(vec(c * h, s * w, 0)))
        long = length * float(rng.uniform(0.25, 0.75))
        slab(geo, (w * 0.26, long, 0.05), foot @ move(0, long * 0.4, 0) @ rotate("x", float(rng.uniform(-22, 10))), (PRIMARY, SECONDARY, BARE)[i % 3], shade(rng))
    for i in range(spars + 1):
        x = float(rng.uniform(-0.8, 0.8)) * w
        y = float(rng.uniform(-0.4, 0.4)) * h
        reach = length * float(rng.uniform(0.8, 1.7))
        points = [(x, y, -0.1), (x + rng.normal(0, 0.1), y + rng.normal(0, 0.1), reach * 0.5), (x + rng.normal(0, 0.3), y - 0.25 * reach, reach)]
        pipe(geo, [(m @ np.array([*p, 1]))[:3] for p in points], 0.05 * float(rng.uniform(0.7, 1.5)), 4, (RUBBER, HOT, BARE)[i % 3], smooth=1)
    if light:
        soul(geo, m @ move(0, 0, -h * 0.1), h * 0.62, 12, 1.0, (w / h * 1.05, 1), 0.7)


def soul(geo, m, radius, sides=16, emit=0.8, squash=(1, 1), long=1.0, code=HEART):
    """The violet light itself: restless plasma in the shape of whatever holds it."""
    n = 7
    section = [(radius * long * math.sin(x), radius * math.cos(x)) for x in np.linspace(-math.pi / 2, math.pi / 2, n)]
    lathe(geo, section, m, sides, code, emit=[emit] * n, cap=(False, False), squash=squash)


def threads(geo, p, q, spread, count, rng, radius=0.035, emit=0.8, sides=4, bow=0.5):
    """Strands of light between two broken ends. `spread` is the radius of the ends (x, y)."""
    p, q = vec(*p), vec(*q)
    m = look(p, q - p)
    for i in range(count):
        t = 2 * math.pi * (i + float(rng.uniform(-0.3, 0.3))) / count
        a = m[:3, 0] * math.cos(t) * spread[0] + m[:3, 1] * math.sin(t) * spread[1]
        turn = t + float(rng.uniform(-0.5, 0.5))
        b = m[:3, 0] * math.cos(turn) * spread[0] + m[:3, 1] * math.sin(turn) * spread[1]
        middle = (p + a + q + b) / 2 - (a + b) / 2 * (1 - bow) + rng.normal(0, 0.04, 3)
        path = [p + a, p + a * 0.8 + (middle - p - a * 0.8) * 0.6, middle, q + b * 0.8 + (middle - q - b * 0.8) * 0.6, q + b]
        isle = Geo.new_isle()
        side = unit(np.cross(q - p, a if np.linalg.norm(a) > 1e-3 else (0, 1, 0.1)))
        other = unit(np.cross(q - p, side))
        rings = []
        for k, point in enumerate(path):
            r = radius * (1.7 if k in (0, 4) else 0.8)
            ring = [point + side * math.cos(x) * r + other * math.sin(x) * r for x in np.arange(sides) * 2 * math.pi / sides]
            rings.append(geo.verts(ring, 0, emit * (0.55 if k in (0, 4) else 1.0)))
        for one, two in zip(rings, rings[1:]):
            geo.strip(one, two, STRIP, isle)
        geo.face(rings[0], HIDDEN, isle)
        geo.face(rings[-1], HIDDEN, isle)


def trailing(geo, foot, way, length, rng, radius=0.05, code=RUBBER, sag=0.12, steps=5, plug=True):
    """Loose cable or hose that streams behind the ship."""
    foot, way = vec(*foot), unit(way)
    side = unit(np.cross(way, (0.2, 1, 0.1)))
    up = np.cross(side, way)
    phase = float(rng.uniform(0, 6))
    path = []
    for i in range(steps + 1):
        t = i / steps
        swing = math.sin(phase + t * 5.5) * sag * length * t
        path.append(foot + way * length * t + side * swing + up * (math.cos(phase + t * 4.2) - math.cos(phase)) * sag * length * t * 0.6)
    pipe(geo, path, radius, 4, code, smooth=1)
    if plug:
        lathe(geo, [(-radius * 2, radius * 1.7), (radius * 3, radius * 1.7), (radius * 3.4, radius)], look(path[-1], path[-1] - path[-2]), 6, BARE, wear=[1, 1, 1])


def tatter(geo, p, q, way, length, rng, code=FOIL, strips=5, tone=0.3):
    """Torn sheet of heat foil that still hangs from the edge p-q and streams along `way`."""
    p, q, way = vec(*p), vec(*q), unit(way)
    side = unit(q - p)
    normal = unit(np.cross(side, way))
    wide = float(np.linalg.norm(q - p))
    for i in range(strips):
        x0 = wide * i / strips
        w = wide / strips * float(rng.uniform(0.7, 1.0))
        long = length * float(rng.uniform(0.35, 1.0))
        phase = float(rng.uniform(0, 6))
        isle = Geo.new_isle()
        rings = []
        for k in range(6):
            t = k / 5
            middle = p + side * (x0 + w / 2 + math.sin(phase + t * 3) * w * 0.35 * t) + way * long * t + normal * math.sin(phase + t * 5) * 0.10 * long * t
            half = w / 2 * (1 - 0.85 * t**1.6)
            twist = math.sin(phase * 1.7 + t * 2.4) * 0.6 * t
            across = side * math.cos(twist) + normal * math.sin(twist)
            over = np.cross(way, across) * 0.018
            rings.append(geo.verts([middle - across * half + over, middle + across * half + over, middle + across * half - over, middle - across * half - over], 0.3))
        for one, two in zip(rings, rings[1:]):
            geo.strip(one, two, code, isle, shade(rng, tone, 0.1))
        geo.face(rings[0], code, isle)
        geo.face(rings[-1], code, isle)


# --- wings ----------------------------------------------------------------------------------


def foil_body(geo, foil, a0, a1, steps, code=MACHINERY, scale=1.0, chords=(0, 0.03, 0.12, 0.3, 0.5, 0.75, 1.0)):
    """Closed body of a foil between two places along its span, a little inside its surface."""
    chords = np.array(chords, float)
    isle = Geo.new_isle()
    rings = []
    for a in np.linspace(a0, a1, steps + 1):
        aa = np.full(len(chords), a)
        up, down = foil.top.points(aa, chords), foil.bottom.points(aa, chords)
        middle = (up + down) / 2
        rings.append(geo.verts(np.concatenate([middle + (up - middle) * scale, (middle + (down - middle) * scale)[::-1]])))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, code, isle, 0.3)
    geo.face(rings[0], code, isle, 0.3)
    geo.face(rings[-1], code, isle, 0.3)


def foil_rib(geo, foil, a, b0, b1, thick=0.08, code=SECONDARY, scale=0.96):
    """Rib of a wing, seen where the skin is gone."""
    chords = np.linspace(b0, b1, 6)
    aa = np.full(6, a)
    up, down = foil.top.points(aa, chords), foil.bottom.points(aa, chords)
    middle = (up + down) / 2
    outline = np.concatenate([middle + (up - middle) * scale, (middle + (down - middle) * scale)[::-1]])
    span = unit(foil.top.points(np.array([min(a + 0.05, foil.count - 1)]), np.array([0.5]))[0] - foil.top.points(np.array([max(a - 0.05, 0)]), np.array([0.5]))[0])
    isle = Geo.new_isle()
    one, two = geo.verts(outline - span * thick / 2, 0.7), geo.verts(outline + span * thick / 2, 0.7)
    geo.strip(one, two, code, isle)
    geo.face(one, code, isle)
    geo.face(two, code, isle)


def foil_spar(geo, foil, b, a0, a1, wide=0.14, code=BARE, scale=0.8, steps=4):
    """Spar along the span at one place of the chord."""
    aa = np.linspace(a0, a1, steps + 1)
    up, down = foil.top.points(aa, np.full(steps + 1, b)), foil.bottom.points(aa, np.full(steps + 1, b))
    chord = unit(foil.top.points(aa, np.full(steps + 1, b + 0.05)) - foil.top.points(aa, np.full(steps + 1, b - 0.05)))
    middle = (up + down) / 2
    isle = Geo.new_isle()
    rings = []
    for m, u, d, c in zip(middle, up, down, chord):
        rings.append(geo.verts([m + (u - m) * scale - c * wide / 2, m + (u - m) * scale + c * wide / 2, m + (d - m) * scale + c * wide / 2, m + (d - m) * scale - c * wide / 2], 0.6))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, code, isle, 0.3)
    geo.face(rings[0], code, isle)
    geo.face(rings[-1], code, isle)


def foil_plate(geo, foil, side, outline, code, rng, height=0.05, torn=None, root=-0.04, curl=None, tone=None, da=0.5, db=0.36, gap=0.012, bevel=0.014):
    """Plate on the top (1) or the underside (-1) of a wing."""
    surface = foil.top if side > 0 else foil.bottom
    if torn:
        outline = tear(outline, torn, rng)
        da = db = None
    plate(geo, surface, outline, sheet(height * float(rng.uniform(0.85, 1.2)), root, bevel, gap), code, da=da, db=db, tone=shade(rng) if tone is None else tone, lift=curl)


def nozzle(geo, m, rng, petals=14, sides=28, gone=(), bent=(), light=None, emit=1.0, inner=HOT):
    """Old engine bell with overlapping petals, some of them bent or lost. `m` looks aft and may be
    scaled: at scale 1 its mouth has a radius of 0.6, like `fighterkit.nozzle`."""
    lathe(geo, [(-0.05, 0.80), (0.04, 0.885), (0.10, 0.895), (0.13, 0.86), (0.22, 0.86), (0.25, 0.89), (0.33, 0.885), (0.38, 0.80)], m, sides,
          codes=[SECONDARY, SECONDARY, BARE, MACHINERY, BARE, SECONDARY, SECONDARY], wear=[0, 1, 1, 0.3, 0.3, 1, 1, 0], cap=(False, False), tone=0.3)  # fmt: skip
    lathe(geo, [(0.30, 0.78), (0.70, 0.72), (1.02, 0.65), (1.04, 0.63), (0.80, 0.63), (0.42, 0.60), (0.24, 0.56)], m, sides, codes=[RUBBER, inner, inner, inner, inner, RUBBER],
          wear=[0, 0, 0.7, 1, 0, 0, 0], cap=(False, False), tone=0.2)  # fmt: skip
    for i in range(petals):
        if i in gone:
            continue
        flare = 0.20 if i in bent else 0.0
        cone = Tube(lambda z, flare=flare: 0.835 - (0.215 - flare) * np.clip((z - 0.34) / 0.86, 0, 1) ** 1.3, m)
        b0, b1 = i * 360 / petals + 1.6, (i + 1) * 360 / petals - 1.6
        low = i % 2
        tip = 1.21 - (0.12 if i in bent else 0) - 0.05 * float(rng.random())
        plate(geo, cone, [(0.36, b0), (0.36, b1), (tip - 0.09, b1 - 1.2), (tip, (b0 + b1) / 2), (tip - 0.09, b0 + 1.2)],
              [(0, -0.012, 0), (0, 0.020 + 0.016 * low, 0.75), (0.008, 0.028 + 0.016 * low, 1)], HOT, da=0.42, tone=0.3 + 0.4 * low)  # fmt: skip
    if light is None:
        light = ENGINE
    lathe(geo, [(0.0, 0.565), (0.25, 0.565), (0.29, 0.47), (0.31, 0.34), (0.30, 0.20), (0.0, 0.20)], m, sides, codes=[HIDDEN, light, light, light, HIDDEN],
          emit=[0.1 * emit, 0.1 * emit, 0.42 * emit, emit, 0.7 * emit, 0.7 * emit], cap=(False, False))  # fmt: skip
    lathe(geo, [(0.10, 0.20), (0.36, 0.215), (0.46, 0.19), (0.66, 0.09), (0.74, 0.0)], m, 14, inner, wear=[0, 0.2, 0.4, 0.2, 0], cap=(False, False), tone=0.15)
    for i in range(6):
        am = math.radians(i * 60 + 22.5)
        vane = m @ matrix(vec(math.cos(am) * 0.44, math.sin(am) * 0.44, 0.37), vec(-math.sin(am), math.cos(am), 0), vec(math.cos(am), math.sin(am), 0), vec(0, 0, 1))
        slab(geo, (0.03, 0.28, 0.05), vane, HOT)


# --- rings ----------------------------------------------------------------------------------


class Hoop(Surface):
    """Ring around the z axis with a section of flat facets: gates, housings, wheels.

    a is the angle in degrees, b runs along the corners of the section, given as (outwards, along z)
    from the middle line, clockwise from the outer front corner."""

    eps = (0.02, 1e-3)

    def __init__(self, radius, corners):
        self.radius, self.corners, self.k = radius, np.array(corners, float), len(corners)

    def points(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        k = np.floor(b).astype(int)
        f = (b - k)[:, None]
        p = self.corners[k % self.k] * (1 - f) + self.corners[(k + 1) % self.k] * f
        t = np.radians(a)
        r = self.radius + p[:, 0]
        return np.stack([np.cos(t) * r, np.sin(t) * r, p[:, 1]], -1)

    def at(self, a, b):
        a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float)))
        k = np.floor(np.where(np.abs(b - np.round(b)) < 0.02, np.round(b) + np.where(b < np.round(b), -0.02, 0.02), b)).astype(int)
        d = self.corners[(k + 1) % self.k] - self.corners[k % self.k]
        n = np.stack([-d[:, 1], d[:, 0]], -1)
        middle = (self.corners[(k + 1) % self.k] + self.corners[k % self.k]) / 2 - self.corners.mean(0)
        n = unit(n * np.where(np.sum(n * middle, -1) < 0, -1, 1)[:, None])
        t = np.radians(a)
        return self.points(a, b), np.stack([np.cos(t) * n[:, 0], np.sin(t) * n[:, 0], n[:, 1]], -1)


def hoop_core(geo, hoop, inset, steps, a0=0.0, a1=360.0, code=MACHINERY):
    """Dark body under the plates of a ring, or of a part of it."""
    whole = abs(a1 - a0 - 360) < 1e-6
    middle = hoop.corners.mean(0)
    size = np.abs(hoop.corners - middle).max(0)
    inner = Hoop(hoop.radius, middle + (hoop.corners - middle) * (1 - inset / size))
    isle = Geo.new_isle()
    rings = [geo.verts(inner.points(np.full(hoop.k, a), np.arange(float(hoop.k)))) for a in np.linspace(a0, a1, steps + 1)[: steps if whole else steps + 1]]
    for one, two in zip(rings, rings[1:] + rings[:1] if whole else rings[1:]):
        geo.strip(one, two, code, isle, 0.4)
    if not whole:
        geo.face(rings[0], code, isle)
        geo.face(rings[-1], code, isle)


def hoop_plates(geo, hoop, cells, facets, pick, rng, height=0.3, root=-0.6, gap=0.12, bevel=0.08, da=None, frame=(0.9, 0.8), plain=()):
    """Plates between the angles in `cells`. `pick(cell, facet)` as in `armour`. Those on the facets
    in `plain` have no bevels. Give `da` where ribs stand between the cells: occlusion is baked
    per vertex, and a plate without inner ones takes the shade of its corners all over."""
    for i, (a0, a1) in enumerate(zip(cells, cells[1:])):
        for facet in facets:
            Detail.coarse = facet in plain
            style = pick(i, facet)
            shift = math.degrees(gap / hoop.radius)
            if style is None:
                count = max(3, round(math.radians(a1 - a0) * hoop.radius / (frame[0] * 5)))
                for a in np.linspace(a0 + shift * 2, a1 - shift * 2, count):
                    girder(geo, *hoop.at(np.full(2, a), np.array([facet + 0.03, facet + 0.97])), frame[0], frame[1], 0.1, SECONDARY)
                continue
            style = style if isinstance(style, dict) else {"code": style}
            long = float(np.linalg.norm(hoop.corners[(facet + 1) % hoop.k] - hoop.corners[facet % hoop.k]))
            split = style.get("split", 1)
            for s in range(split):
                b0, b1 = facet + s / split + gap / long / 2, facet + (s + 1) / split - gap / long / 2
                outline = [(a0 + shift, b0), (a1 - shift, b0), (a1 - shift, b1), (a0 + shift, b1)]
                if style.get("tear"):
                    outline = tear(outline, style["tear"], rng)
                plate(geo, hoop, outline, sheet(style.get("height", height) * float(rng.uniform(0.75, 1.3)), root, bevel, 0.0), style["code"], da=None if style.get("tear") else da, tone=style.get("tone", shade(rng)))
    Detail.coarse = False


def hoop_rib(geo, hoop, angle, wide, proud, code=SECONDARY, edge=BARE, tone=0.45, deep=0.8):
    """Frame that runs once around the section of a ring and stands `proud` of its plates."""
    middle = hoop.corners.mean(0)
    size = np.abs(hoop.corners - middle).max(0)
    half = math.degrees(wide / 2 / hoop.radius)
    bevel = min(wide, proud) * 0.25
    small = math.degrees(bevel / hoop.radius)
    isle = Geo.new_isle()
    rows = []
    for a, out, wear in ((-half, -deep, 0), (-half, proud - bevel, 0.8), (-half + small, proud, 1), (half - small, proud, 1), (half, proud - bevel, 0.8), (half, -deep, 0)):
        grown = Hoop(hoop.radius, middle + (hoop.corners - middle) * (1 + out / size))
        rows.append(geo.verts(grown.points(np.full(hoop.k, angle + a), np.arange(float(hoop.k))), wear))
    for i, (one, two) in enumerate(zip(rows, rows[1:])):
        geo.strip(one, two, (code, edge, code, edge, code)[i], isle, tone)
    geo.strip(rows[-1], rows[0], HIDDEN, isle)
