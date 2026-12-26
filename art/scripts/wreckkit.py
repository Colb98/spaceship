"""The old human fleet, a hundred years dead: building blocks of the Iron Graveyard, on top of shipkit.

Bleached plates over dark frames. Where a plate is gone the frames stand open, where one is torn
its edge is ragged and curls up, and what still flies is held together by things that do not belong
there: patches of other ships, wire, sinew, and a violet light that nobody has explained.
"""

import math

import finekit
import numpy as np
from alienkit import Sweep, core
from finekit import DICE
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
        first = len(out)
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
        if finekit.on():
            out[first:] = fray(out[first:], q, way)
    return out


def fray(line, end, way):
    """Small teeth on a torn edge, for close views: no rip runs straight between two corners."""
    points = [*(np.array(p) for p in line), end]
    out = []
    for p, q in zip(points, points[1:]):
        out.append(tuple(p))
        long = float(np.linalg.norm(q - p))
        count = int(DICE.integers(1, 4))
        for t in np.sort(DICE.uniform(0.12, 0.88, count)):
            out.append(tuple(p + (q - p) * t + way * float(DICE.uniform(-0.09, 0.11)) * min(1.0, long / max(np.linalg.norm(way), 1e-6))))
    return out


def thin(height, bevel, gap, thick=0.05):
    """Section of a torn sheet: no thicker than it is, so that its edge stands free over what lies below."""
    return [(gap + 0.10, height - thick - 0.012, 0.0), (gap + 0.006, height - thick, 0.4), (gap, height - bevel * 0.7, 0.9), (gap + bevel * 0.7, height, 1.0)]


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
                    if finekit.on() and not Detail.coarse:
                        k, j = facet % loft.k, (facet + 1) % loft.k
                        guts(geo, loft, min(front[fold(k)], front[fold(j)]) - 0.05, max(back[fold(k)], back[fold(j)]) + 0.05, facet + 0.08, facet + 0.92, -inset * 0.98, -inset * 0.30, 2)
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
                fine = finekit.on() and not Detail.coarse
                tall = style.get("height", height) * float(rng.uniform(0.8, 1.3))
                curl = style.get("curl", 0.0)
                lift = None
                if curl:
                    a0, a1 = max(f), min(r)
                    lift = lambda a, _b, a0=a0, a1=a1, curl=curl: curl * np.clip((a0 - a) / (a0 - a1) * 1.4 - 0.4, 0, 1) ** 2  # noqa: E731
                section = thin(tall, bevel, gap) if fine and torn else sheet(tall, -inset * 1.05, bevel, gap)
                plate(geo, loft, outline, section, style["code"], da=(0.3 if fine and (torn or curl) else da) if fine or not torn else None, db=0.25 if fine and (torn or curl) else db,
                      tone=style.get("tone", shade(rng)), lift=lift, fill_code=style.get("fill"), emit=style.get("emit", 0.0))  # fmt: skip
                if fine and torn:  # the frames that the rip has laid bare
                    ribs(geo, loft, [z + 0.02 for z in front], [z - 0.02 for z in back], facet, fold, inset, frame)
                if fine and style.get("rivets", True):
                    ahead, behind = min(f) - 0.09, max(r) + 0.09
                    for z in (ahead, behind) if not torn else (ahead,):
                        ends = loft.points(np.full(2, z), np.array([facet + s0 + 0.01, facet + s1 - 0.01]))
                        margin = 0.10 / max(float(np.linalg.norm(ends[1] - ends[0])), 0.25) * (s1 - s0)
                        rivets(geo, loft, [(z, facet + s0 + margin), (z, facet + s1 - margin)], 0.38, tall)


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
        girder(geo, *loft.at(zs, np.full(3, facet + b)), wide * 0.6, deep * 0.7, inset * 0.62, BARE, plain=True)


def bed(geo, surface, outline, depth=0.2, emit=0.6, code=HEART, da=0.8, db=0.5):
    """The violet light deep behind open frames."""
    plate(geo, surface, outline, [(0, -depth - 0.03, 0), (0.02, -depth, 0)], MACHINERY, fill_code=code, emit=emit, da=da, db=db)


def girder(geo, points, normals, wide, deep, inset=0.0, code=SECONDARY, tone=0.45, plain=False):
    """Rectangular bar along points on a surface; its outer face lies `inset` below them. For close views
    it is what it always was: a beam with two flanges and a web between them, unless it is `plain`."""
    points = np.asarray(points, float)
    along = unit(np.gradient(points, axis=0))
    side = unit(np.cross(normals, along))
    isle = Geo.new_isle()
    rings = []
    section = ((0, -1), (0, 1), (1, 1), (1, -1))
    if finekit.on() and not Detail.coarse and not plain:
        section = ((0, -1), (0, 1), (0.17, 1), (0.17, 0.26), (0.83, 0.26), (0.83, 1), (1, 1), (1, -1), (0.83, -1), (0.83, -0.26), (0.17, -0.26), (0.17, -1))
    for p, n, s in zip(points, normals, side):
        rings.append(geo.verts([p - n * (inset + deep * low) + s * wide / 2 * w for low, w in section], 0.55))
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
    if finekit.on():
        weld_on(geo, surface, a, b, corners, turn, height, size)
        near, far = on(surface, a, b, [(0, 0), (1, 1)])
        step = 0.5 if size < 0.055 else 0.9
        da, db = step * abs(far[0] - near[0]), step * abs(far[1] - near[1])  # about half a metre, in the units of the surface
    plate(geo, surface, outline, [(0, root, 0), (0, height - 0.02, 0.8), (0.02, height, 1.0), (0.08, height, 0)], code, tone=shade(rng), da=da, db=db)
    for i in range(rivets):
        t = (i + 0.5) / rivets
        for x, y in ((-w * 0.8, h * (1 - 2 * t) * 0.86), (w * 0.8, h * (1 - 2 * t) * 0.86)):
            (pa, pb), = on(surface, a, b, [(x, y)], turn)
            rivet(geo, surface.frame(pa, pb, height), size)


def weld_on(geo, surface, a, b, corners, turn, height, size):
    """How a patch was fixed, seen from close by: a bead of welding along some of its edges, screws in a row
    along the others."""
    count = len(corners)
    bead = int(DICE.integers(0, count))
    large = size > 0.055
    for i in range(count):
        p, q = np.array(corners[i]), np.array(corners[(i + 1) % count])
        long = float(np.linalg.norm(q - p))
        if i == bead or (i == (bead + 2) % count and not large):
            # Laid by an unsteady hand, with gaps
            t0 = float(DICE.uniform(0.0, 0.2))
            while t0 < 0.9:
                t1 = min(1.0, t0 + float(DICE.uniform(0.3, 0.8)))
                spots = [p + (q - p) * t for t in np.linspace(t0, t1, max(3, int(long * (t1 - t0) / (0.12 if large else 0.06))))]
                line = np.array(on(surface, a, b, spots, turn))
                points, normals = surface.at(line[:, 0], line[:, 1])
                bead_of(geo, points + normals * height * 0.45, normals, 0.07 if large else min(0.045, height * 0.42))
                t0 = t1 + float(DICE.uniform(0.05, 0.25))
            continue
        if large:
            continue
        inner = 1 - 0.075 / max(min(abs(x) for x in np.max(np.abs(corners), 0)), 0.1)
        line = on(surface, a, b, [p * inner, q * inner], turn)
        rivets(geo, surface, line, 0.22, height, size * 0.5)


def bead_of(geo, points, normals, radius, code=HOT):
    """Bead of welding: one frozen drop behind the other."""
    way = unit(np.gradient(points, axis=0))
    side = np.cross(normals, way)
    isle, rings = Geo.new_isle(), []
    count = len(points)
    for i in range(count):
        drop = (0.68, 1.18, 0.95)[i % 3] * float(DICE.uniform(0.85, 1.15)) * (0.5 if i in (0, count - 1) else 1.0)
        middle = points[i] + side[i] * radius * float(DICE.uniform(-0.18, 0.18))
        rings.append(geo.verts([middle + (side[i] * math.cos(t) + normals[i] * math.sin(t) * 0.8) * radius * drop for t in np.radians((-25, 25, 65, 115, 155, 205))], 0.35))
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, code, isle, 0.65)
    geo.face(rings[0], code, isle, 0.65)
    geo.face(rings[-1], code, isle, 0.65)


def rivets(geo, surface, line, step, height=0.0, radius=0.022, code=BARE):
    """Row of flush screws along a line of (a, b) places. One in twelve has fallen out."""
    line = np.array(line, float)
    fine = np.concatenate([p + (q - p) * np.linspace(0, 1, 9)[:, None] for p, q in zip(line, line[1:])])
    points = surface.points(fine[:, 0], fine[:, 1])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    count = max(2, int(along[-1] / step) + 1)
    spots = np.linspace(0, along[-1], count)
    a, b = np.interp(spots, along, fine[:, 0]), np.interp(spots, along, fine[:, 1])
    points, normals = surface.at(a, b)
    for p, n in zip(points, normals):
        if DICE.random() < 0.08:
            continue
        side = unit(np.cross(n, (0.3, 0.2, 0.9)))
        other = np.cross(n, side)
        isle = Geo.new_isle()
        rows = [geo.verts([p + n * (height + up) + (side * math.cos(t) + other * math.sin(t)) * radius * k for t in np.arange(5) * math.pi / 2.5], wear) for up, k, wear in ((-0.01, 1.15, 0.2), (radius * 0.42, 0.8, 1.0))]
        geo.strip(rows[0], rows[1], code, isle)
        geo.face(rows[1], code, isle)
        geo.face(rows[0], HIDDEN, isle)


def rivet(geo, m, radius):
    if finekit.on():
        lathe(geo, [(-0.02, radius * 1.4), (radius * 0.24, radius * 1.25), (radius * 0.60, radius * 0.86), (radius * 0.85, radius * 0.45)], m @ rotate("x", -90), 9, BARE, wear=[0.4, 0.8, 1, 1], cap=(False, True))
        return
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
    core(geo, sweep, count if not finekit.on() else 12, (steps or (n - 1) * 2 + 2) * (2 if finekit.on() else 1), 1.0, code)
    if finekit.on():
        strands(geo, sweep, radius, code)
        roots(geo, sweep, radius, code)
    return sweep


def strands(geo, sweep, radius, code=SINEW, count=3):
    """Fibres of a living rope: thinner cords that wind around it and leave it here and there."""
    steps = max(8, int(sweep.length / (radius * 2.4)))
    ts = np.linspace(0.015, 0.985, steps)
    for k in range(count):
        turns = float(DICE.uniform(0.5, 1.4)) * (1 if DICE.random() < 0.7 else -1)
        phase = (k + float(DICE.uniform(-0.3, 0.3))) / count
        p, n = sweep.at(ts, (phase + turns * ts) % 1)
        thick = radius * float(DICE.uniform(0.22, 0.40))
        free = np.clip(finekit.ripple(steps, 2) * 2 - 1.2, 0, 1) * radius * 0.7
        path = p + n * (free - thick * 0.25)[:, None]
        ends = np.clip(np.minimum(ts, 1 - ts) * 12, 0.25, 1)
        core(geo, Sweep([(q, thick * e, thick * e) for q, e in zip(path, ends)], up=sweep.up, keel=1.0), 6, steps, 1.0, code)


def roots(geo, sweep, radius, code=SINEW):
    """Both ends of a living rope spread into toes that hold on to the metal."""
    for a, s in ((0.0, -1), (1.0, 1)):
        count = int(DICE.integers(3, 7))
        tangent, side, up = (x[0] for x in sweep.axes(np.array([a])))
        foot = sweep.centre(np.array([a]))[0]
        for k in range(count):
            t = (k / (count - 1) - 0.5) * 2.5 + float(DICE.uniform(-0.35, 0.35))
            way = unit(tangent * s * math.cos(t) + side * math.sin(t))
            long = radius * float(DICE.uniform(2.2, 7.5))
            bend = np.cross(up, way) * long * float(DICE.uniform(-0.2, 0.2))
            path = [foot - tangent * s * radius * 1.2 + side * math.sin(t) * radius * 0.5, foot + way * long * 0.35 + up * radius * 0.35, foot + way * long * 0.7 + bend, foot + way * long + bend * 1.6 - up * radius * 0.35]
            size = radius * float(DICE.uniform(0.32, 0.5))
            core(geo, Sweep([(p, size * w, size * w * 0.85) for p, w in zip(path, (1.3, 1.0, 0.65, 0.12))], up=up, keel=1.0), 6, 6, 1.0, code)


def creep(geo, surface, a, b, turn, long, radius, forks=2, light=0.8, lift=0.05):
    """Tendril that has crawled over the plates from a place of a surface, `turn` degrees from forward,
    divides on its way and holds on with small toes. The violet light runs in its back."""
    steps = max(5, int(long / (radius * 2.2)))
    step = long / steps
    spot, heading = np.array([a, b], float), turn
    path, normals, branches = [], [], []
    for i in range(steps + 1):
        p, n = surface.at(spot[0], spot[1])
        path.append(p[0] + n[0] * (lift + radius * 0.35))
        normals.append(n[0])
        heading += float(DICE.normal(0, 11))
        t = math.radians(heading)
        if forks and i in (steps // 3, steps * 2 // 3):
            branches.append((spot.copy(), heading + float(DICE.choice([-1, 1])) * float(DICE.uniform(28, 55)), 1 - i / steps))
        elif i % 2 and 0 < i < steps:  # toes on both sides
            side = float(DICE.choice([-1, 1]))
            toe = on(surface, *spot, [(math.sin(t + side * 1.2) * radius * k, math.cos(t + side * 1.2) * radius * k) for k in (1.6, 3.4)])
            q, m = surface.at(np.array([x for x, _ in toe]), np.array([y for _, y in toe]))
            size = radius * 0.34 * (1 - 0.6 * i / steps)
            core(geo, Sweep([(path[-1], size * 1.4, size * 1.2), (q[0] + m[0] * (lift + size), size, size * 0.8), (q[1] + m[1] * (lift - size * 0.5), size * 0.2, size * 0.2)], up=n[0], keel=1.0), 6, 6, 1.0, SINEW)
        (spot,) = (np.array(x) for x in on(surface, *spot, [(math.sin(t) * step, math.cos(t) * step)]))
    middle = unit(np.mean(normals, 0))
    sizes = radius * (1 - 0.82 * np.linspace(0, 1, steps + 1) ** 1.3) * (1 + 0.35 * (finekit.ripple(steps + 1, 3) - 0.5))
    sweep = Sweep([(p, r, r * 0.75) for p, r in zip(path, sizes)], up=middle, keel=1.0)
    core(geo, sweep, 9, steps * 2 + 2, 1.0, SINEW)
    if light:
        vein(geo, sweep, 0.25, 0.04, 0.96, radius * 0.5, light, steps)
    for place, course, share in branches:
        creep(geo, surface, place[0], place[1], course, long * share * float(DICE.uniform(0.55, 0.9)), radius * 0.62, forks - 1, light * 0.9, lift)


def vein(geo, sweep, b, a0=0.08, a1=0.92, width=0.06, emit=0.7, steps=9, lift=0.02):
    """Thread of the violet light along a rope: it gathers in places and nearly dies between them."""
    isle = Geo.new_isle()
    steps = steps * 2 - 1
    if finekit.on():
        # Thinner, with a thread on each side that leaves it and comes back
        steps = max(steps, min(90, int(sweep.length * (a1 - a0) / 0.10)))
        if width > 0.03:
            width *= 0.62
            for s in (1, -1):
                hair(geo, sweep, b, s, a0, a1, width * 0.42, emit * 0.7, lift)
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


def hair(geo, sweep, b, s, a0, a1, width, emit, lift):
    """Thread of light beside a vein, which wanders over the flank of the rope."""
    steps = int(np.clip(sweep.length * (a1 - a0) / 0.055, 10, 70))
    ts = np.linspace(a0, a1, steps)
    away = s * (0.02 + 0.19 * finekit.ripple(steps, steps / 26))
    p, n = sweep.at(ts, (b + away) % 1)
    side = np.cross(n, unit(np.gradient(p, axis=0)))
    light = emit * np.clip(finekit.ripple(steps, steps / 14) * 1.7 - 0.55, 0, 1)
    isle = Geo.new_isle()
    rows = [[geo.vert(q, 0, e) for q, e in zip(p + side * width * k + n * lift * 0.5, light)] for k in (-0.5, 0.5)]
    for i in range(steps - 1):
        if max(light[i], light[i + 1]) < 0.05:
            continue
        q = (rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i])
        c = np.cross(geo.v[q[1]] - geo.v[q[0]], geo.v[q[2]] - geo.v[q[0]])
        geo.face(q[::-1] if np.dot(c, n[i]) > 0 else q, STRIP, isle, 0.5, uv=((0, 0),) * 4, decal=0.0)


def lashing(geo, m, radius, z0, z1, turns, thick, code=RUBBER, sides=4, per_turn=11, squash=(1, 1), rng=None):
    """Wire or sinew wound around a joint. The z axis of `m` runs along the joint."""
    if finekit.on():
        sides, per_turn = 8, per_turn * 1.5
    count = int(turns * per_turn) + 1
    path = []
    for i in range(count):
        t = i / (count - 1)
        angle = 2 * math.pi * turns * t
        z = z0 + (z1 - z0) * t
        if rng is not None:
            z += float(rng.normal(0, thick * (0.15 if finekit.on() else 0.5)))
        r = (radius(z) if callable(radius) else radius) + thick * 0.6
        path.append((m @ np.array([math.cos(angle) * r * squash[0], math.sin(angle) * r * squash[1], z, 1]))[:3])
    pipe(geo, path, thick, sides, code)


def strap(geo, loft, z, wide, b0, b1, height=0.13, code=BARE, slant=0.0, db=0.5):
    """Steel band laid around a body, over everything else, with a buckle in the middle."""
    if finekit.on():
        for edge in (-0.36, 0.36):
            rivets(geo, loft, [(z + wide * edge, b) for b in np.linspace(b0 + 0.1, b1 - 0.1, 12)], 0.17, height, 0.018)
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
        if finekit.on():
            # A beam that has been bent until it broke: its flanges end at different lengths
            line = [(spar @ np.array([float(DICE.normal(0, 0.02)) * k, h * 0.45 - 0.05 * h * k, (k / 3 - 0.5) * long, 1]))[:3] for k in range(4)]
            girder(geo, line, np.tile(spar[:3, 1], (4, 1)), 0.16 * w, h * 0.9, 0, BARE, 0.25)
            for y in (1, -1):
                foot = spar @ move(0, h * 0.42 * y, long / 2 - 0.02) @ (np.eye(4) if y > 0 else rotate("z", 180))
                rag(geo, foot, 0.15 * w, length * float(DICE.uniform(0.12, 0.3)), float(DICE.uniform(0.2, 1.3)), BARE, 0.3, 0.03, rows=4)
            continue
        slab(geo, (0.11 * w, h * 0.9, long), spar, BARE, 0.25)
        slab(geo, (0.17 * w, h * 0.16, long * 0.9), spar @ move(0, h * 0.44, -long * 0.05), SECONDARY)
        slab(geo, (0.17 * w, h * 0.16, long * 0.8), spar @ move(0, -h * 0.44, -long * 0.1), SECONDARY)
    if finekit.on():
        torn_root(geo, m, w, h, length, light)
        return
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


def torn_root(geo, m, w, h, length, light):
    """The rest of a `stump` for close views: rags of skin that have been bent outwards, stringers, a loom of
    wires, hoses that drip, and the glow behind them."""
    count = 15
    for i in range(count):
        t = 2 * math.pi * (i + float(DICE.uniform(-0.2, 0.2))) / count
        c, s = math.cos(t), math.sin(t)
        k = (abs(c) ** 4 + abs(s) ** 4) ** -0.25
        out = unit(vec(c * h, s * w, 0))
        foot = m @ matrix(vec(c * k * w * 0.98, s * k * h * 0.70, 0.18), np.cross(out, (0, 0, 1)), out, vec(0, 0, 1))
        rag(geo, foot, w * float(DICE.uniform(0.26, 0.42)), length * float(DICE.uniform(0.25, 0.7)), float(DICE.uniform(-0.7, 0.1)), (PRIMARY, SECONDARY, BARE, PRIMARY)[i % 4], shade(DICE), rows=5)
    for i in range(7):  # stringers
        x, y = (i / 6 * 2 - 1) * w * 0.92, h * float(DICE.choice([-0.9, 0.9]))
        long = length * float(DICE.uniform(0.3, 0.9))
        girder(geo, [(m @ np.array([x, y, z, 1]))[:3] for z in (-0.1, long * 0.6, long)], np.tile(m[:3, 1] * np.sign(y), (3, 1)), 0.07, 0.10, 0, BARE)
    for i in range(10):
        x, y = float(DICE.uniform(-0.85, 0.85)) * w, float(DICE.uniform(-0.5, 0.5)) * h
        reach = length * float(DICE.uniform(0.5, 1.6))
        thick = float(DICE.choice([0.014, 0.018, 0.03, 0.05]))
        points = [(x, y, -0.1), (x + DICE.normal(0, 0.05), y + DICE.normal(0, 0.05), reach * 0.4), (x + DICE.normal(0, 0.18), y - 0.10 * reach, reach * 0.75), (x + DICE.normal(0, 0.34), y - 0.32 * reach, reach)]
        pipe(geo, [(m @ np.array([*p, 1]))[:3] for p in points], thick, 8, (RUBBER, HOT, BARE, RUBBER)[i % 4], smooth=1)
    if light:
        soul(geo, m @ move(0, 0, 0.14), h * 0.46, 20, 1.0, (w / h * 1.3, 1), 0.6)


def rag(geo, m, wide, long, bend, code=PRIMARY, tone=0.5, thick=0.022, rows=6):
    """Strip of skin that has been torn off at one end: it grows along the z axis of `m`, bends towards y
    and ends in points."""
    isle, rings = Geo.new_isle(), []
    angle, y, z = 0.0, 0.0, 0.0
    skew = float(DICE.uniform(-0.3, 0.3))
    for i in range(rows):
        t = i / (rows - 1)
        half = wide / 2 * (1 - 0.55 * t**1.5) * float(DICE.uniform(0.82, 1.1))
        x = skew * wide * t
        n = vec(0, math.cos(angle), -math.sin(angle))
        ring = [vec(x - half, y, z), vec(x, y + wide * 0.03, z + (long * 0.10 if i == rows - 1 else 0)), vec(x + half, y, z - (long * 0.08 if i == rows - 1 else 0))]
        both = [*(p + n * thick / 2 for p in ring), *(p - n * thick / 2 for p in ring[::-1])]
        rings.append(geo.verts([(m @ np.append(p, 1))[:3] for p in both], 0.35 + 0.65 * t))
        angle += bend / rows * 1.6
        y, z = y + math.sin(angle) * long / rows, z + math.cos(angle) * long / rows
    for one, two in zip(rings, rings[1:]):
        geo.strip(one, two, code, isle, tone)
    geo.face(rings[0], code, isle, tone)
    geo.face(rings[-1], BARE, isle, tone)


def hole(geo, surface, a, b, radius, height=0.055, out=False):
    """Where a shot went in (or `out`): a black hole in a plate, its rim torn into petals."""
    m = surface.frame(a, b, height)
    lathe(geo, [(-0.02, radius * 1.12), (radius * 0.10, radius * 1.06), (radius * 0.12, radius * 0.94), (0.004, radius * 0.86), (0.003, 0.0)], m @ rotate("x", -90), 13, codes=[HOT, BARE, RUBBER, RUBBER], wear=[0.2, 1, 1, 0, 0], cap=(False, False), tone=0.8)
    for k in range(9):
        t = 2 * math.pi * (k + float(DICE.uniform(-0.25, 0.25))) / 9
        c, s = math.cos(t), math.sin(t)
        lean = float(DICE.uniform(0.5, 1.2)) if out else float(DICE.uniform(0.1, 0.5))
        foot = m @ matrix(vec(c * radius, 0, s * radius), vec(-s, 0, c), unit(vec(-c * lean, 1, -s * lean)), unit(vec(c, lean, s)))
        rag(geo, foot, radius * 0.7, radius * float(DICE.uniform(0.35, 0.8)), 0.6, HOT, 0.75, 0.012, rows=3)


def guts(geo, surface, a0, a1, b0, b1, low, high, count=3, code=SECONDARY):
    """What a missing plate shows between the frames: pipes with couplings, a loom of wires, small boxes.
    The space reaches from `low` to `high` metres above the surface, both below 0."""
    along = np.linspace(a0, a1, 6)
    size = (high - low) * 0.32
    for k in range(count):
        b = b0 + (b1 - b0) * (k + 0.5 + float(DICE.uniform(-0.2, 0.2))) / count
        jog = float(DICE.uniform(-0.12, 0.12)) * (b1 - b0)
        bs = b + jog * (along > (a0 + a1) / 2 + float(DICE.uniform(-0.2, 0.2)) * (a1 - a0))
        p, n = surface.at(along, bs)
        path = p + n * (low + size)
        kind = int(DICE.integers(0, 3))
        if kind == 0:
            pipe(geo, path, size * 0.8, 10, (HOT, BARE, SECONDARY)[k % 3], shade(DICE))
            for i in (1, 3):
                lathe(geo, [(-size * 0.8, size * 0.8), (-size * 0.7, size * 1.2), (size * 0.7, size * 1.2), (size * 0.8, size * 0.8)], look(path[i] * 0.5 + path[i + 1] * 0.5, path[i + 1] - path[i]), 6, BARE, wear=[0, 1, 1, 0], cap=(False, False))
        elif kind == 1:  # a loom, tied up here and there
            side = np.cross(n, unit(np.gradient(path, axis=0)))
            for j in range(4):
                t = 1.571 * j
                thin = size * 0.34
                sway = np.sin(np.linspace(0, 5, 6) + j) * thin * 0.7
                pipe(geo, path + side * (math.cos(t) * thin * 1.5 + sway)[:, None] + n * math.sin(t) * thin * 1.3, thin, 8, (RUBBER, HOT, RUBBER, BARE)[j])
            for i in (1, 3):
                lathe(geo, [(-size * 0.25, size * 0.9), (-size * 0.2, size * 1.05), (size * 0.2, size * 1.05), (size * 0.25, size * 0.9)], look(path[i], path[i + 1] - path[i - 1]), 10, RUBBER, cap=(False, False))
        else:
            for i in (1, 2, 4):
                here = surface.frame(along[i], b, low)
                wide = size * float(DICE.uniform(1.4, 2.6))
                box(geo, (wide, size * 2.0, wide * float(DICE.uniform(1.0, 1.8))), here @ move(0, size, 0), size * 0.15, (code, BARE, FOIL)[int(DICE.integers(0, 3))], tone=shade(DICE))
                lathe(geo, [(0, size * 0.4), (size * 0.5, size * 0.4), (size * 0.6, size * 0.25)], here @ move(0, size * 2, 0) @ rotate("x", -90), 8, BARE, wear=[0, 1, 1])


def ram(geo, p, q, radius, side, share=0.56, code=SECONDARY):
    """Hydraulic cylinder from p to q: barrel, gland, polished rod, and an eye with a pin at both ends.
    `side` is the axis of the pins."""
    p, q = vec(*p), vec(*q)
    m, r = look(p, q - p), radius
    sides = 16 if r > 0.1 else 10
    long = float(np.linalg.norm(q - p))
    end = long * share
    lathe(geo, [(r * 0.6, r * 0.7), (r * 0.8, r), (r * 1.5, r * 1.12), (r * 1.6, r), (end - r * 1.3, r), (end - r * 1.2, r * 1.14), (end - r * 0.3, r * 1.14), (end, r * 0.8), (end, r * 0.52), (long - r * 1.3, r * 0.52), (long - r * 1.2, r * 0.75), (long - r * 0.4, r * 0.75)], m, sides,
          codes=[code, BARE, code, code, BARE, BARE, code, RUBBER, BARE, code, code], wear=[1, 1, 1, 0.2, 0.2, 1, 1, 1, 0, 0, 1, 1])  # fmt: skip
    for at in (p, q):
        lathe(geo, [(-r * 0.75, r * 0.5), (-r * 0.7, r * 0.95), (r * 0.7, r * 0.95), (r * 0.75, r * 0.5)], look(at, side), sides, code, wear=[1, 1, 1, 1])
        lathe(geo, [(-r * 1.05, r * 0.38), (r * 1.05, r * 0.38)], look(at, side), 8, BARE, wear=[1, 1])
    for z in (r * 2.2, end - r * 1.9):  # ports for the oil
        lathe(geo, [(r * 0.8, r * 0.34), (r * 1.3, r * 0.34), (r * 1.35, r * 0.2)], look((m @ np.array([0, 0, z, 1]))[:3], m[:3, 1]), 6, BARE, wear=[0, 1, 1])


def hose(geo, path, radius, code=RUBBER, smooth=1):
    """Rubber hose with a pressed fitting at both ends."""
    path = [vec(*p) for p in path]
    pipe(geo, path, radius, 8, code, smooth=smooth)
    for p, q in ((path[0], path[1]), (path[-1], path[-2])):
        lathe(geo, [(-radius, radius * 1.1), (0, radius * 1.55), (radius * 1.6, radius * 1.55), (radius * 1.7, radius * 1.25), (radius * 3.2, radius * 1.2), (radius * 3.4, radius)], look(p, q - p), 8, codes=[BARE, BARE, BARE, HOT, HOT], wear=[1, 1, 1, 1, 0.4, 0.6], cap=(True, False))


def run(geo, surface, line, radius, lift=0.05, code=RUBBER, count=1, clips=0.8, metal=BARE):
    """Cables that somebody has laid over the plates: they follow the surface through (a, b) places and are
    held by clips."""
    line = np.array(line, float)
    fine = np.concatenate([p + (q - p) * np.linspace(0, 1, 9)[:, None] for p, q in zip(line, line[1:])])
    p, n = surface.at(fine[:, 0], fine[:, 1])
    keep = np.concatenate([[True], np.linalg.norm(np.diff(p, axis=0), axis=1) > 1e-4])
    p, n = p[keep], n[keep]
    for _ in range(3):  # no sharp bends, and no jumps over the creases of a hull
        p[1:-1], n[1:-1] = (p[:-2] + p[1:-1] * 2 + p[2:]) / 4, unit(n[:-2] + n[1:-1] * 2 + n[2:])
    side = np.cross(n, unit(np.gradient(p, axis=0)))
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    for k in range(count):
        out = (k - (count - 1) / 2) * radius * 2.3 + radius * 0.5 * (finekit.ripple(len(p), 3) - 0.5)
        pipe(geo, p + side * out[:, None] + n * (lift + radius * 0.8), radius * (1 if k % 2 else 0.8), 8, (code, HOT, code)[k % 3])
    for z in np.arange(clips * 0.4, along[-1], clips):
        i = int(np.searchsorted(along, z))
        i = min(max(i, 1), len(p) - 1)
        m = matrix(p[i] + n[i] * (lift + radius * 0.7), side[i], n[i], unit(p[i] - p[i - 1]))
        box(geo, (radius * (2.3 * count + 1.6), radius * 2.6, radius * 2.0), m, radius * 0.4, metal)


def soul(geo, m, radius, sides=16, emit=0.8, squash=(1, 1), long=1.0, code=HEART):
    """The violet light itself: restless plasma in the shape of whatever holds it."""
    n = 7
    if finekit.on():
        n, sides = 11, max(sides, 20)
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
    if finekit.on():
        steps *= 2
    for i in range(steps + 1):
        t = i / steps
        swing = math.sin(phase + t * 5.5) * sag * length * t
        path.append(foot + way * length * t + side * swing + up * (math.cos(phase + t * 4.2) - math.cos(phase)) * sag * length * t * 0.6)
    pipe(geo, path, radius, 4 if not finekit.on() else 9, code, smooth=1)
    if plug and finekit.on():
        end = look(path[-1], path[-1] - path[-2])
        lathe(geo, [(-radius * 3, radius * 1.05), (-radius * 2.6, radius * 1.6), (radius * 1.6, radius * 1.6), (radius * 2.0, radius * 1.9), (radius * 3.4, radius * 1.9), (radius * 3.6, radius * 1.5), (radius * 2.6, radius * 1.3)], end, 14, codes=[RUBBER, RUBBER, BARE, BARE, BARE, RUBBER],
              wear=[0, 0.5, 0.5, 1, 1, 1, 0])  # fmt: skip
        for k in range(4):  # copper that has been pulled out
            t = 1.57 * k + phase
            d = end[:3, 0] * math.cos(t) + end[:3, 1] * math.sin(t)
            tip = end[:3, 3] + d * radius * float(DICE.uniform(0.6, 2.4)) + end[:3, 2] * radius * float(DICE.uniform(5, 9))
            pipe(geo, [end[:3, 3] + d * radius * 0.5 + end[:3, 2] * radius * 2, end[:3, 3] + d * radius * 0.7 + end[:3, 2] * radius * 4, tip], radius * 0.16, 5, HOT)
    elif plug:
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
        count = 6 if not finekit.on() else 16
        for k in range(count):
            t = k / (count - 1)
            middle = p + side * (x0 + w / 2 + math.sin(phase + t * 3) * w * 0.35 * t) + way * long * t + normal * math.sin(phase + t * 5) * 0.10 * long * t
            half = w / 2 * (1 - 0.85 * t**1.6)
            if finekit.on():  # ragged along both sides
                half *= float(DICE.uniform(0.72, 1.12))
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
    count = 6 if not finekit.on() else 15
    chords = np.linspace(b0, b1, count)
    aa = np.full(count, a)
    up, down = foil.top.points(aa, chords), foil.bottom.points(aa, chords)
    middle = (up + down) / 2
    outline = np.concatenate([middle + (up - middle) * scale, (middle + (down - middle) * scale)[::-1]])
    span = unit(foil.top.points(np.array([min(a + 0.05, foil.count - 1)]), np.array([0.5]))[0] - foil.top.points(np.array([max(a - 0.05, 0)]), np.array([0.5]))[0])
    isle = Geo.new_isle()
    one, two = geo.verts(outline - span * thick / 2, 0.7), geo.verts(outline + span * thick / 2, 0.7)
    geo.strip(one, two, code, isle)
    geo.face(one, code, isle)
    geo.face(two, code, isle)
    if not finekit.on():
        return
    # Flanges along both edges, and the holes that every rib has
    for edge, s in ((up, 1), (down, -1)):
        line = middle + (edge - middle) * scale
        girder(geo, line, np.tile(unit(np.mean(up - down, 0)) * s, (count, 1)), thick * 2.4, thick * 0.28, 0, code, plain=True)
    across = unit(np.mean(up - down, 0))
    for t in np.arange(1.5, count - 1.5, 2.6):
        i = int(t)
        high = float(np.linalg.norm(up[i] - down[i])) * scale
        if high < thick * 2:
            continue
        for s in (1, -1):
            m = look(middle[i] + span * thick * 0.5 * s, span * s, across)
            lathe(geo, [(-0.01, high * 0.33), (0.018, high * 0.30), (0.002, high * 0.26), (0.001, 0)], m, 11, codes=[BARE, RUBBER, RUBBER], wear=[0.6, 1, 0, 0], cap=(False, False))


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
    if finekit.on():  # caps on both edges, and stiffeners across
        for edge, s in ((up, 1), (down, -1)):
            line = middle + (edge - middle) * scale
            girder(geo, line, unit(edge - middle), wide * 1.9, wide * 0.3, 0, SECONDARY, plain=True)
        for t in np.linspace(0.08, 0.92, max(3, int((a1 - a0) * 6))):
            u, d = (np.array([np.interp(t, np.linspace(0, 1, steps + 1), x[:, k]) for k in range(3)]) for x in (up, down))
            c = (u + d) / 2
            slab(geo, (wide * 1.5, float(np.linalg.norm(u - d)) * scale * 0.92, wide * 0.22), look(c, unit(up[-1] - up[0]), unit(u - d)), SECONDARY)


def foil_plate(geo, foil, side, outline, code, rng, height=0.05, torn=None, root=-0.04, curl=None, tone=None, da=0.5, db=0.36, gap=0.012, bevel=0.014):
    """Plate on the top (1) or the underside (-1) of a wing."""
    surface = foil.top if side > 0 else foil.bottom
    if torn:
        outline = tear(outline, torn, rng)
        da = db = None
    tall = height * float(rng.uniform(0.85, 1.2))
    if not finekit.on():
        plate(geo, surface, outline, sheet(tall, root, bevel, gap), code, da=da, db=db, tone=shade(rng) if tone is None else tone, lift=curl)
        return
    # Fine steps along the chord: that is where a wing bends. Rows of screws along its spars.
    plate(geo, surface, outline, thin(tall, bevel, gap, 0.04) if torn else sheet(tall, root, bevel, gap), code, da=0.16 if curl else 0.25, db=0.09, tone=shade(rng) if tone is None else tone, lift=curl)
    if curl is None and not torn:
        corners = np.array(outline)
        lo, hi = corners.min(0), corners.max(0)
        chord = np.linalg.norm(np.diff(surface.points(np.full(2, lo[0]), np.array([lo[1], hi[1]])), axis=0)) / (hi[1] - lo[1])
        middle = corners.mean(0)
        shrunk = middle + (corners - middle) * np.maximum(1 - 2 * np.array([0.035, 0.09 / chord]) / (hi - lo), 0.5)
        for i in (1, 3):
            rivets(geo, surface, [shrunk[i], shrunk[(i + 1) % 4]], 0.36, tall, 0.019)


def nozzle(geo, m, rng, petals=14, sides=28, gone=(), bent=(), light=None, emit=1.0, inner=HOT):
    """Old engine bell with overlapping petals, some of them bent or lost. `m` looks aft and may be
    scaled: at scale 1 its mouth has a radius of 0.6, like `fighterkit.nozzle`."""
    if finekit.on():
        bell(geo, m, rng, petals, gone, bent, ENGINE if light is None else light, emit)
        return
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


def bell(geo, m, rng, petals, gone, bent, light, emit):
    """`nozzle` for close views: a manifold, petals with ribs, hinges and burnt lips over a second ring of
    them, a liner with cooling slots, gutters that hold the flame, and a turbine behind the fire."""
    k = float(np.linalg.norm(m[:3, 0]))  # metres of one unit
    at = lambda r, t, z: (m @ np.array([math.cos(t) * r, math.sin(t) * r, z, 1]))[:3]  # noqa: E731
    lathe(geo, [(-0.05, 0.80), (0.02, 0.875), (0.04, 0.89), (0.09, 0.90), (0.10, 0.885), (0.12, 0.86), (0.23, 0.86), (0.25, 0.885), (0.26, 0.90), (0.31, 0.895), (0.33, 0.885), (0.38, 0.80)], m, 36,
          codes=[SECONDARY, SECONDARY, BARE, SECONDARY, MACHINERY, MACHINERY, MACHINERY, SECONDARY, BARE, SECONDARY, SECONDARY], wear=[0, 1, 1, 1, 0.6, 0.3, 0.3, 0.6, 1, 1, 1, 0], cap=(False, False), tone=0.3)  # fmt: skip
    # Manifold in the groove, with a feed for every second petal
    lathe(geo, [(0.175 + 0.034 * math.sin(t), 0.885 + 0.034 * math.cos(t)) for t in np.linspace(0, 2 * math.pi, 9)], m, 36, HOT, cap=(False, False), tone=0.6)
    for i in range(petals):
        t = 2 * math.pi * (i + 0.5) / petals
        pipe(geo, [at(0.90, t, 0.18), at(0.945, t, 0.24), at(0.93, t, 0.33), at(0.86, t, 0.42)], 0.012 * k, 8, (HOT, BARE)[i % 2], smooth=2)
        lathe(geo, [(-0.02, 0.026), (0.0, 0.032), (0.03, 0.032), (0.04, 0.02)], look(at(0.90, t, 0.06), at(1.0, t, 0.06) - at(0.9, t, 0.06)) @ np.diag([k, k, k, 1]), 6, BARE, wear=[0, 1, 1, 1])
    # Liner with cooling slots
    liner = [(0.26, 0.60), (0.42, 0.615), (0.55, 0.628), (0.70, 0.636), (0.85, 0.636), (1.00, 0.63), (1.05, 0.628), (1.06, 0.645), (1.00, 0.66), (0.70, 0.725), (0.30, 0.79)]
    lathe(geo, liner, m, 48, codes=[RUBBER, HOT, HOT, HOT, HOT, HOT, BARE, HOT, HOT, RUBBER], wear=[0, 0, 0.1, 0.1, 0.2, 0.5, 1, 1, 0.4, 0, 0], cap=(False, False), tone=0.35)
    for z in (0.50, 0.64, 0.78, 0.92):
        lathe(geo, [(z - 0.012, 0.637), (z - 0.006, 0.620), (z + 0.010, 0.618), (z + 0.016, 0.637)], m, 36, HOT, wear=[0, 1, 1, 0], cap=(False, False), tone=0.7)
    for i in range(petals):
        for layer in (1, 0):
            if i in gone and layer == 0:
                continue
            flare = 0.20 if i in bent and layer == 0 else 0.0
            shift = 0.5 * layer
            cone = Tube(lambda z, flare=flare, layer=layer: 0.835 - 0.022 * layer - (0.215 - flare) * np.clip((z - 0.34) / 0.86, 0, 1) ** 1.3, m)
            wide = 360 / petals
            b0, b1 = (i + shift) * wide + 0.9, (i + 1 + shift) * wide - 0.9
            tip = 1.21 - (0.12 if i in bent else 0) - 0.05 * float(rng.random()) - 0.05 * layer
            lip = [(tip - 0.075 * abs(2 * s - 1) ** 1.5 - 0.035 * float(DICE.random()) ** 2, b0 + 0.6 + (b1 - b0 - 1.2) * s) for s in np.linspace(1, 0, 11)]
            plate(geo, cone, [(0.36, b0), (0.36, b1), *lip], [(0.0, -0.010, 0.2), (0, 0.012, 0.9), (0.005, 0.018, 1)], HOT, da=0.12, db=3.2, tone=0.25 + 0.35 * (i % 2) + 0.3 * layer)
            if layer:
                continue
            for s, high in ((0.12, 0.016), (0.5, 0.026), (0.88, 0.016)):  # ribs, and a hinge at the root
                b = b0 + (b1 - b0) * s
                zs = np.linspace(0.38, tip - 0.10 - 0.05 * abs(2 * s - 1), 6)
                p, n = cone.at(zs, np.full(6, b))
                girder(geo, p + n * (0.018 + high) * k, n, 0.018 * k, (high + 0.01) * k, 0, BARE if s == 0.5 else HOT, 0.4, plain=True)
            hinge = cone.frame(0.40, (b0 + b1) / 2, 0.03 * k)
            box(geo, (0.09 * k, 0.05 * k, 0.07 * k), hinge, 0.008 * k, SECONDARY)
            lathe(geo, [(-0.07, 0.014), (-0.066, 0.019), (0.066, 0.019), (0.07, 0.014)], hinge @ move(0, 0.028 * k, 0) @ rotate("y", 90) @ np.diag([k, k, k, 1]), 10, BARE, wear=[1, 1, 1, 1])
            # The rod that pulls it open; under a bent one it has snapped
            p, n = cone.at(np.array([0.30, 0.52, 0.66]), np.full(3, b1 + 0.9))
            head = p[2] + n[2] * 0.03 * k if i not in bent else p[1] + n[1] * 0.16 * k
            pipe(geo, [p[0] + n[0] * 0.05 * k, p[1] + n[1] * 0.045 * k], 0.013 * k, 9, SECONDARY)
            pipe(geo, [p[1] + n[1] * 0.045 * k, head], 0.008 * k, 8, BARE)
    # Fire, and in front of it the gutters that hold it
    lathe(geo, [(0.0, 0.565), (0.20, 0.565), (0.24, 0.50), (0.26, 0.42), (0.265, 0.34), (0.255, 0.26), (0.24, 0.20), (0.0, 0.20)], m, 36, codes=[HIDDEN, light, light, light, light, light, HIDDEN],
          emit=[0.1 * emit, 0.1 * emit, 0.30 * emit, 0.8 * emit, emit, 0.8 * emit, 0.6 * emit, 0.6 * emit], cap=(False, False))  # fmt: skip
    for r in (0.30, 0.44):
        lathe(geo, [(0.335, r - 0.018), (0.300, r), (0.335, r + 0.018), (0.342, r + 0.014), (0.318, r), (0.342, r - 0.014)], m, 36, HOT, wear=[1, 0.4, 1, 1, 0, 1], cap=(False, False), tone=0.8)
    for i in range(12):
        t = 2 * math.pi * i / 12 + 0.13
        vane = m @ matrix(vec(math.cos(t) * 0.39, math.sin(t) * 0.39, 0.325), vec(-math.sin(t), math.cos(t), 0), vec(math.cos(t), math.sin(t), 0), vec(0, 0, 1)) @ rotate("y", 18)
        slab(geo, (0.012, 0.36 if i % 2 else 0.20, 0.045), vane, HOT, 0.7)
    # Last stage of the turbine: a ring of blades against the light, and the cone in the middle
    for i in range(36):
        t = 2 * math.pi * i / 36
        if i in (7, 8, 21):
            continue
        blade = m @ matrix(vec(math.cos(t) * 0.375, math.sin(t) * 0.375, 0.285), vec(-math.sin(t), math.cos(t), 0), vec(math.cos(t), math.sin(t), 0), vec(0, 0, 1)) @ rotate("y", 38)
        slab(geo, (0.006, 0.34, 0.040), blade, HOT, 0.3)
    cone = [(0.10, 0.20), (0.30, 0.212), (0.33, 0.216), (0.345, 0.205), (0.42, 0.198), (0.50, 0.175), (0.58, 0.14), (0.66, 0.09), (0.72, 0.045), (0.74, 0.0)]
    lathe(geo, cone, m, 32, HOT, wear=[0, 0.2, 1, 1, 0.3, 0.2, 0.2, 0.3, 0.5, 0.8], cap=(False, False), tone=0.35)
    for i in range(8):  # slots in the cone
        t = 2 * math.pi * i / 8
        slab(geo, (0.012, 0.010, 0.16), look(at(0.196, t, 0.42), at(0.150, t, 0.56) - at(0.196, t, 0.42), at(1, t, 0) - at(0, t, 0)) @ np.diag([k, k, k, 1]), RUBBER)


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
