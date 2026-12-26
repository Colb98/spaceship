"""Shapes for models that fill the screen: the bosses.

`Model(name, fine=...)` turns them on. The functions of alienkit and stationkit then build with these,
from the same arguments and the same dice, so that a model keeps its design and gains what a close
look needs: domed scales with a keel, horns that bend evenly, veins of light between lips, lenses in
the skin, windows in frames. `dress` puts fittings on the plates of machines; scripts call it
themselves.
"""

import math

import numpy as np
import shipkit
from shipkit import (
    BARE, HIDDEN, LAMP, LENS, PRIMARY, RUBBER, SECONDARY, SHELL, SINEW, STRIP, UPRIGHT, Curve, Geo, Plane, bolt, box, lathe, look, move, pipe,
    plate, port, rotate, unit, vec, vent,
)  # fmt: skip

DICE = np.random.default_rng(41)  # of its own: more detail must not move the parts of a model


def on():
    """Whether the model being built is one for close views."""
    return shipkit.FINE > 0


def ripple(count, waves=3, seed=None):
    """Smooth noise from 0 to 1 along a line of `count` points."""
    rng = DICE if seed is None else np.random.default_rng(seed)
    t = np.linspace(0, 1, count)
    out = sum(np.sin(t * 2 * math.pi * waves * k + rng.uniform(0, 7)) / k for k in (1.0, 2.3, 4.1))
    return np.clip(0.5 + out / 3.2, 0, 1)


def rows_between(sweep, knots, turn=13.0, ridges=0, depth=0.035):
    """Adds rings to the (a, scale) knots of a shell, so that it follows the bend of its limb.
    `ridges` adds rings of growth, as horns have them."""
    out = [knots[0]]
    for (a0, s0), (a1, s1) in zip(knots, knots[1:]):
        lo, hi = (float(np.clip(a, 0, 1)) for a in (a0, a1))
        if hi > lo:
            way = sweep.axes(np.linspace(lo, hi, 5))[0]
            bend = np.degrees(np.sum(np.arccos(np.clip(np.sum(way[1:] * way[:-1], 1), -1, 1))))
            steps = max(1, math.ceil(bend / turn))
            waves = round(ridges * (hi - lo) / max(knots[-1][0] - knots[0][0], 1e-6)) if ridges else 0
            steps = max(steps, waves * 3)
            for k in range(1, steps):
                f = k / steps
                swell = depth * (1 if k % 3 == 1 else -0.35) if waves else 0
                out.append((a0 + (a1 - a0) * f, s0 + (s1 - s0) * f + swell))
        out.append((a1, s1))
    return out


def wrap(geo, rings):
    """Texture coordinates in metres for each ring of a limb, in one piece all the way round: charts
    that meet in the middle of a horn would show as patches."""
    p = np.array([[geo.v[i] for i in ring] for ring in rings])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=2).mean(1))])
    girth = np.linalg.norm(p - np.roll(p, 1, 1), axis=2).sum(1).mean()
    shift = DICE.uniform(-8, 8, 2)
    around = shift[1] + np.arange(p.shape[1] + 1) / p.shape[1] * girth
    return [(shift[0] + float(a), around) for a in along]


def shield(geo, surface, a0, a1, low, high, tip, aim, thick, tall, code=SHELL, tone=0.5, nu=8, nv=7):
    """One scale of armour: broad at the root, drawn out to a point, domed, with a keel."""
    half, middle = (high - low) / 2, (high + low) / 2
    knee = 1 - tip / (a1 - a0)
    u = np.concatenate([np.linspace(0, knee, nu // 2 + 1)[:-1], knee + (1 - knee) * np.sin(np.linspace(0, math.pi / 2, nu - nu // 2))])
    past = np.clip((u - knee) / (1 - knee), 0, 1)
    wide = np.where(u < knee, 0.90 + 0.10 * np.sin(u / knee * math.pi / 2), np.maximum(1 - past**1.8, 0) ** 0.8)
    wide = np.maximum(wide, 0.07) * (1 + 0.05 * (ripple(nu, 2) - 0.5) * (u > 0))
    v = np.linspace(-1, 1, nv)
    line = middle + (aim - middle) * past

    def place(i, j, out, height):
        """Points by index: `out` widens the outline, `height` is measured from the surface."""
        q = v[j] * (1 + out)
        a = a0 + (a1 - a0) * (u[i] + np.where(i == nu - 1, out * 0.4, 0) - np.where(i == 0, out * 0.4, 0))
        p, n = surface.at(a, line[i] + q * wide[i] * half)
        return p + n * np.asarray(height)[:, None]

    i, j = (x.reshape(-1) for x in np.meshgrid(np.arange(nu), np.arange(nv), indexing="ij"))
    keel = np.exp(-((v[j] / 0.17) ** 2)) * np.sin(np.clip(u[i], 0, 1) * math.pi * 0.62) * thick * 0.55
    dome = (1 - v[j] ** 2) * thick * 0.75 * (0.4 + 0.6 * np.sin(np.clip(u[i], 0, 1) * math.pi * 0.8))
    top = tall * u[i] + thick + dome + keel
    isle = Geo.new_isle()
    grid = np.array(geo.verts(place(i, j, 0.0, top), 0.3)).reshape(nu, nv)
    rim = [(k, 0) for k in range(nu)] + [(nu - 1, k) for k in range(1, nv)] + [(k, nv - 1) for k in range(nu - 2, -1, -1)] + [(0, k) for k in range(nv - 2, 0, -1)]
    ri, rj = np.array(rim).T
    lip = geo.verts(place(ri, rj, 0.07, tall * u[ri] + thick * 0.45), 0.6)
    foot = geo.verts(place(ri, rj, 0.05, np.full(len(rim), -thick * 1.5)))
    for x in range(nu - 1):
        for y in range(nv - 1):
            geo.face((grid[x, y], grid[x + 1, y], grid[x + 1, y + 1], grid[x, y + 1]), code, isle, tone)
    edge = [int(grid[x, y]) for x, y in rim]
    geo.strip(edge, lip, code, isle, tone)
    geo.strip(lip, foot, code, isle, tone)
    geo.face(foot, HIDDEN, isle)


def thorn(geo, base, tip, radius, code, bend, tone):
    """Curved thorn that swells at the root and runs out evenly."""
    base, tip, bend = vec(*base), vec(*tip), vec(*bend)
    control = (base + tip) / 2 + bend * 2
    big = radius > shipkit.FINE * 12
    sides, t = (9, np.array([0, 0.12, 0.3, 0.5, 0.7, 0.87, 1])) if big else (7, np.array([0, 0.3, 0.65, 1]))
    path = base * ((1 - t) ** 2)[:, None] + control * (2 * t * (1 - t))[:, None] + tip * (t**2)[:, None]
    size = radius * np.maximum(np.where(t < 0.12, 1.12 - t, (1 - t) ** 0.85), 0.03)
    way = unit(np.gradient(path, axis=0))
    side = unit(np.cross(way[0], (0, 1, 0) if abs(way[0][1]) < 0.9 else (1, 0, 0)))
    turn = np.arange(sides) * 2 * math.pi / sides
    isle, rings = Geo.new_isle(), []
    for p, d, r in zip(path, way, size):
        side = unit(side - d * np.dot(side, d))
        other = np.cross(d, side)
        rings.append(geo.verts(p + r * (np.cos(turn)[:, None] * side + np.sin(turn)[:, None] * other)))
    charts = wrap(geo, rings)
    for k in range(len(rings) - 1):
        geo.strip(rings[k], rings[k + 1], code, isle, tone, uv=(charts[k], charts[k + 1]))
    geo.face(rings[0], HIDDEN, isle)
    geo.face(rings[-1], code, isle, tone)


def vein(geo, surface, points, width, emit, lift, code=STRIP, lips=SINEW, deep=None):
    """Light that shows between two lips of flesh. It swells and thins on its way, and its line is
    a curve through the (a, b) points."""
    points = np.array(points, float)
    rough = surface.points(points[:, 0], points[:, 1])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rough, axis=0), axis=1))])
    keep = np.concatenate([[True], np.diff(along) > 1e-6])
    count = int(np.clip(along[-1] / (width * 1.4), len(points), 160))
    place = Curve(along[keep], points[keep])(np.linspace(0, along[-1], count))
    p, n = surface.at(place[:, 0], place[:, 1])
    side = np.cross(n, unit(np.gradient(p, axis=0)))
    t = np.linspace(-1, 1, count)
    half = width / 2 * (1 - 0.8 * np.abs(t) ** 4) * (0.68 + 0.5 * ripple(count, max(2, count // 14)))
    shine = emit * (0.7 + 0.3 * ripple(count, max(2, count // 9)))
    deep = width * 1.1 if deep is None else deep
    lip = width * 0.42 * (1 - 0.6 * np.abs(t) ** 4)

    def row(out, height, light=0.0):
        start = len(geo.v)
        geo.verts(p + side * np.broadcast_to(out, count)[:, None] + n * np.broadcast_to(height, count)[:, None])
        if np.ndim(light) or light:
            geo.emit[start:] = list(np.broadcast_to(light, count))
        return list(range(start, start + count))

    def band(rows, band_code):
        isle = Geo.new_isle()
        across = np.arange(len(rows)) * width * 0.3
        length = np.linspace(0, along[-1], count)
        for k, (a, b) in enumerate(zip(rows, rows[1:])):
            for i in range(count - 1):
                q, uv = (a[i], a[i + 1], b[i + 1], b[i]), [(length[i], across[k]), (length[i + 1], across[k]), (length[i + 1], across[k + 1]), (length[i], across[k + 1])]
                c = np.cross(geo.v[q[2]] - geo.v[q[0]], geo.v[q[3]] - geo.v[q[1]])
                if np.dot(c, n[i]) > 0:  # game space is left-handed, see shipkit.decal
                    q, uv = q[::-1], uv[::-1]
                geo.face(q, band_code, isle, 0.5, uv=tuple(uv), decal=0.0)

    band([row(-half, lift, shine * 0.55), row(0.0, lift + width * 0.10, shine), row(half, lift, shine * 0.55)], code)
    if lips is None or width < shipkit.FINE * 7:
        return
    for s in (1, -1):
        rows = [row(s * half * 0.93, lift - width * 0.12), row(s * (half + lip * 0.55), lift + lip * 0.62), row(s * (half + lip * 1.35), lift + lip * 0.22),
                row(s * (half + lip * 2.2), lift - deep)]  # fmt: skip
        band(rows, lips)


def lens(geo, surface, a, b, size, code=STRIP, emit=0.6, lift=0.0, lip=SINEW):
    """Small light organ in the skin: a drop of light held by a lip, turned any way it likes."""
    m = surface.frame(a, b, lift)
    x, y, z = m[:3, 0], m[:3, 2], m[:3, 1]
    turn, long = DICE.uniform(0, math.pi), DICE.uniform(1.0, 1.9)
    c, s = math.cos(turn), math.sin(turn)
    m = np.stack([np.append(x * c + y * s, 0), np.append(y * c - x * s, 0), np.append(z, 0), m[:, 3]], 1)
    r = size * 0.5
    lathe(geo, [(-r * 0.8, r * 1.75), (r * 0.10, r * 1.42), (r * 0.34, r * 1.16), (r * 0.14, r * 0.92)], m, 11, lip, cap=(False, False), squash=(1, long), tone=0.45)
    lathe(geo, [(r * 0.02, r * 0.98), (r * 0.26, r * 0.62), (r * 0.36, 0.0)], m, 11, code, emit=[emit * 0.4, emit * 0.8, emit], cap=(False, False), squash=(1, long))


def eyeball(geo, position, forward, radius, light=STRIP, emit=1.0, lids=True):
    """An eye that looks back: a wet black ball, an iris of burning threads, a slit, and lids."""
    m = look(position, forward)
    r, sides = radius, 28
    lathe(geo, [(-0.6 * r, 1.12 * r), (-0.05 * r, 1.42 * r), (0.2 * r, 1.34 * r), (0.3 * r, 1.12 * r), (0.12 * r, 0.98 * r)], m, sides,
          codes=[SHELL, SHELL, SINEW, SINEW], cap=(False, False), tone=0.65)  # fmt: skip
    edge = 0.92  # where the iris begins, as an angle above the rim
    lathe(geo, [(r * math.sin(x), r * math.cos(x)) for x in np.linspace(-0.3, edge, 7)], m, sides, LENS, cap=(False, False))
    turn = np.arange(sides) * 2 * math.pi / sides
    threads = 0.45 + 0.55 * DICE.random(sides) ** 1.5
    isle, rings = Geo.new_isle(), []
    for x, level in ((edge, 0.12), (edge + 0.05, 0.75), (edge + 0.2, 1.0), (edge + 0.36, 0.5), (math.pi / 2 - 0.02, 0.35)):
        k = 0.992
        local = np.stack([np.cos(turn) * r * k * math.cos(x), np.sin(turn) * r * k * math.cos(x), np.full(sides, r * k * math.sin(x))], -1)
        start = len(geo.v)
        rings.append(geo.verts(local @ m[:3, :3].T + m[:3, 3]))
        geo.emit[start:] = list(emit * level * threads)
    for a, b in zip(rings, rings[1:]):
        geo.strip(a, b, light, isle)
    geo.face(rings[-1], light, isle)
    geo.face(rings[0], HIDDEN, isle)
    lathe(geo, [(r * 0.90, r * 0.52), (r * 1.0, r * 0.40), (r * 1.035, 0.0)], m, 16, LENS, cap=(False, False), squash=(0.24, 1.0))
    if not lids:
        return
    for s, stop in ((1, 0.62), (-1, 0.80)):  # the upper lid hangs lower
        isle, sheets = Geo.new_isle(), []
        across, over = np.linspace(-1.35, 1.35, 11), np.linspace(0, 1, 6)
        for scale in (1.17, 1.02):
            sheet = []
            for f in over:
                angle = 1.9 + (stop - 1.9) * f + 0.25 * (across / 1.35) ** 2 * f
                bulge = scale + (0.05 if scale > 1.1 else 0) * np.sin(f * math.pi * 2.5) * (f > 0.35)
                local = np.stack([np.sin(across), np.cos(across) * np.sin(angle) * s, np.cos(across) * np.cos(angle)], -1) * (r * np.asarray(bulge))
                sheet.append(geo.verts(local @ m[:3, :3].T + m[:3, 3], 0.4))
            sheets.append(sheet)
        for sheet in sheets:
            for a, b in zip(sheet, sheet[1:]):
                geo.strip(a, b, SHELL if sheet is sheets[0] else SINEW, isle, 0.6, closed=False)
        outer, inner = ([sheet[0], [q[-1] for q in sheet], sheet[-1][::-1], [q[0] for q in sheet][::-1]] for sheet in sheets)
        for a, b in zip(outer, inner):
            geo.strip(a, b, SINEW, isle, 0.5, closed=False)


def net(geo, m, radius, stretch, cords=6, thick=0.05, code=SINEW):
    """Cords of flesh around an egg of the given radius that sits at the matrix, z outwards."""
    for k in range(cords):
        turn, sway, start = 2 * math.pi * (k + DICE.uniform(-0.2, 0.2)) / cords, DICE.uniform(0.2, 0.5), DICE.uniform(0, 6)
        path = []
        for x in np.linspace(-0.4, DICE.uniform(0.75, 1.25), 7):
            t = turn + sway * math.sin(x * 3.1 + start)
            local = np.array([math.cos(t) * math.cos(x), math.sin(t) * math.cos(x), math.sin(x) * stretch]) * radius * 1.015
            path.append(m[:3, :3] @ local + m[:3, 3])
        pipe(geo, path, radius * thick * DICE.uniform(0.7, 1.3), 7, code)


# --- machines -------------------------------------------------------------------------------


def pane(geo, surface, a, b, width, height, code=LAMP, emit=0.6, lift=0.0, frame=SECONDARY, tone=0.5):
    """Lit window that lies back in a frame. `width` runs along b, `height` along a."""
    m = surface.frame(a, b, lift)
    x, y = width / 2, height / 2
    t = min(width, height) * 0.22
    isle = Geo.new_isle()
    rows = []
    for out, high, wear in ((t * 1.5, -t, 0.2), (t * 1.1, t * 0.55, 0.7), (t * 0.25, t * 0.6, 0.5), (0.0, t * 0.05, 0.0)):
        local = np.array([(-x - out, high, -y - out), (x + out, high, -y - out), (x + out, high, y + out), (-x - out, high, y + out)])
        rows.append(geo.verts(local @ m[:3, :3].T + m[:3, 3], wear))
    for p, q in zip(rows, rows[1:]):
        geo.strip(p, q, frame, isle, tone)
    glass = geo.verts([geo.v[i] for i in rows[-1]], 0.0, emit)
    geo.face(glass, code, isle)
    geo.face(rows[0], HIDDEN, isle)


def hatch(geo, m, wide, long, high, code=SECONDARY, metal=BARE, tone=0.5):
    """Access cover: a raised lid with cut corners, a groove around it, bolts and a grip."""
    face, x, y = Plane(m), wide / 2, long / 2
    cut = min(wide, long) * 0.16
    outline = [(-y + cut, -x), (y - cut, -x), (y, -x + cut), (y, x - cut), (y - cut, x), (-y + cut, x), (-y, x - cut), (-y, -x + cut)]
    e = high * 0.3
    g = min(wide, long) * 0.10
    plate(geo, face, outline, [(0, -high * 0.5, 0), (0, high - e, 0.7), (e, high, 0.9), (g, high, 0.2), (g + e, high * 0.4, 0), (g + e * 2.5, high * 0.4, 0), (g + e * 3.5, high * 1.05, 0.7)], code, tone=tone)
    r = min(wide, long) * 0.035
    for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        bolt(geo, m @ move(j * (x - cut * 0.9), high, i * (y - cut * 0.9)), r, r * 0.7, metal)
    pipe(geo, [(m @ np.array([q[0] * wide, high * q[1], q[2] * long, 1]))[:3] for q in ((-0.14, 0.9, 0.22), (-0.14, 1.9, 0.22), (0.14, 1.9, 0.22), (0.14, 0.9, 0.22))], r * 0.8, 6, metal)


def ducts(geo, m, wide, long, thick, count=3, code=BARE, clamp=SECONDARY, tone=0.5):
    """Parallel pipes with a step in them, held by clamps."""
    jog = wide * 0.22 * (1 if DICE.random() < 0.5 else -1)
    turn = DICE.uniform(-0.2, 0.2) * long
    for k in range(count):
        x = (k - (count - 1) / 2) * thick * 2.7
        path = [(x - jog / 2, -0.4, -long / 2), (x - jog / 2, 1, -long / 2 + thick), (x - jog / 2, 1, turn - abs(jog) / 2), (x + jog / 2, 1, turn + abs(jog) / 2), (x + jog / 2, 1, long / 2 - thick), (x + jog / 2, -0.4, long / 2)]
        pipe(geo, [(m @ np.array([p[0], p[1] * thick, p[2], 1]))[:3] for p in path], thick * DICE.uniform(0.62, 0.95), 8, code, tone)
    for z, x in ((-long * 0.36, -jog / 2), (long * 0.36, jog / 2)):
        box(geo, (thick * 2.7 * count + thick, thick * 1.5, thick * 1.2), m @ move(x, thick * 0.9, z), thick * 0.2, clamp, tone=tone)


def ribs(geo, m, wide, long, high, count=5, code=SECONDARY, tone=0.5):
    """Low bars side by side, for stiffness and for grip."""
    for k in range(count):
        z = (k - (count - 1) / 2) * long / count
        box(geo, (wide * (1 if k % 2 else 0.86), high, long / count * 0.42), m @ move(0, high * 0.3, z), high * 0.25, code, tone=tone, taper=high * 0.3)


def terrace(geo, m, wide, long, high, code=SECONDARY, tone=0.5):
    """Two plates on one another, the upper one with a notch."""
    face, x, y = Plane(m), wide / 2, long / 2
    c, e = min(wide, long) * 0.2, high * 0.25
    s = 1 if DICE.random() < 0.5 else -1
    lower = [(-y, -x), (y - c, -x), (y, -x + c), (y, x), (-y + c, x), (-y, x - c)]
    upper = [(-y * 0.72, -x * 0.7), (y * 0.1, -x * 0.7), (y * 0.1, -x * 0.25), (y * 0.7, -x * 0.25), (y * 0.7, x * 0.66), (-y * 0.72, x * 0.66)]
    for outline, base, top in ((lower, -high * 0.5, high * 0.6), (upper, high * 0.3, high * 1.25)):
        outline = [(a, b * s) for a, b in outline]
        plate(geo, face, outline, [(0, base, 0), (0, top - e, 0.7), (e, top, 1.0)], code, tone=float(np.clip(tone + DICE.uniform(-0.2, 0.2), 0, 1)))


def dress(geo, surface, a, b, wide, long, high, lift=0.0, codes=(SECONDARY, SECONDARY, PRIMARY), metal=BARE, kinds=None, light=None, turn=None):
    """One small fitting on a large plate: what tells the eye how big the plate is. `wide` and
    `long` are metres along b and a, `high` how far it stands out, `lift` the height of the plate.
    `kinds` limits the choice, `light` gives some of them a small lamp of that code."""
    m = surface.frame(a, b, lift)
    quarter = DICE.integers(0, 4) if turn is None else turn
    if quarter % 2:
        wide, long = long, wide
    m = m @ rotate("y", 90 * int(quarter))
    kind = str(DICE.choice(kinds or ("hatch", "vent", "ducts", "ribs", "terrace", "ports")))
    code, shade = int(DICE.choice(codes)), float(DICE.uniform(0.25, 0.75))
    if kind == "hatch":
        hatch(geo, m, wide * 0.8, long * 0.8, high * 0.5, code, metal, shade)
    elif kind == "vent":
        k = min(wide, long) / 0.5  # `vent` has the measures of a fighter
        small = Geo()
        vent(small, np.eye(4), long * 0.85 / k, wide * 0.7 / k, max(4, int(long / wide * 5)), code, metal, 0.045, tone=shade)
        geo.add(small, m @ np.diag([k, min(k, high / 0.05), k, 1.0]))
    elif kind == "ducts":
        ducts(geo, m, wide * 0.8, long, min(high * 0.45, wide * 0.09), int(DICE.integers(2, 5)), metal, code, shade)
    elif kind == "ribs":
        ribs(geo, m, wide * 0.75, long * 0.85, high * 0.6, int(DICE.integers(4, 7)), code, shade)
    elif kind == "terrace":
        terrace(geo, m, wide * 0.85, long * 0.85, high * 0.6, code, shade)
    else:
        r = min(wide, long) * 0.2
        for k in range(max(1, int(long / (r * 3.2)))):
            z = (k - (max(1, int(long / (r * 3.2))) - 1) / 2) * r * 3.0
            port(geo, m @ move(0, 0, z), r, metal, RUBBER, r * 0.5, high * 0.4, 14)
    if light is not None and DICE.random() < 0.5:
        r = min(wide, long) * 0.05
        lathe(geo, [(0, r * 1.5), (r, r * 1.3), (r * 0.9, r)], m @ move(wide * 0.42, 0, long * 0.42) @ UPRIGHT, 10, metal, cap=(False, False))
        lathe(geo, [(r * 0.6, r), (r * 1.3, r * 0.6), (r * 1.5, 0)], m @ move(wide * 0.42, 0, long * 0.42) @ UPRIGHT, 10, light, emit=[0.6, 0.8, 1], cap=(False, False))
