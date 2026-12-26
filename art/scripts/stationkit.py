"""Building blocks of stations, on top of shipkit: beams, drums, tanks, trusses, windows, dishes.

Stations are a hundred times the size of a fighter, so plates are metres wide, and rows of lit
windows and railings give the eye something to measure with.
"""

import math

import finekit
import numpy as np
from shipkit import (
    ACCENT, BARE, FOIL, HIDDEN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, STRIP, UPRIGHT, Geo,
    Loft, Plane, Tube, box, lathe, look, matrix, move, panel_grid, pipe, plate, prism, profile, seam,
    skin, slab, unit, vec,
)  # fmt: skip


def quad(geo, surface, a, b, width, height, code, emit=0.0, lift=0.02, tone=0.5):
    """Single face that lies on a surface: `width` runs along b, `height` along a."""
    if finekit.on() and code >= STRIP:
        finekit.pane(geo, surface, a, b, width, height, code, emit, lift)
        return
    e = surface.eps
    origin, normal = (r[0] for r in surface.at(a, b))
    da = unit(surface.points(np.array([a + e[0]]), np.array([b]))[0] - origin)
    db = np.cross(normal, da)
    p = origin + normal * lift
    corners = [p + da * height / 2 * i + db * width / 2 * j for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    if np.dot(np.cross(corners[1] - corners[0], corners[2] - corners[0]), normal) > 0:
        corners = corners[::-1]
    geo.face(geo.verts(corners, 0, emit), code, Geo.new_isle(), tone, uv=((0, 0),) * 4, decal=0.0)


def windows(geo, surface, spots, rng, width=0.45, height=0.75, lift=0.02, lit=0.72):
    """Lit windows at (a, b) positions; some rooms are dark."""
    for a, b in spots:
        if rng.random() < lit:
            quad(geo, surface, a, b, width, height, LAMP, float(rng.uniform(0.12, 0.6)), lift)


def style(code, height=0.18, tone=0.5, **more):
    return {"code": code, "height": height, "tone": tone, "bevel": 0.045, "support": 0, "db": None, **more}


def rect_section(w, h, c):
    """Right half of a box section with chamfers of size c."""
    return [(w - c, h), (w, h - c), (w, -h + c), (w - c, -h)]


class Beam:
    """Straight structural member from p to q with a chamfered box section and plates on it."""

    def __init__(self, p, q, w, h, up=(0, 1, 0), chamfer=None, taper=1.0):
        p, q = vec(*p), vec(*q)
        self.length = float(np.linalg.norm(q - p))
        self.m = look(p, q - p, up)
        c = min(w, h) * 0.32 if chamfer is None else chamfer
        self.loft = Loft(
            [(0, rect_section(w, h, c)), (self.length, rect_section(w * taper, h * taper, c * taper))], m=self.m
        )
        self.w, self.h = w, h

    def build(self, geo, bays, pick, rng, inset=0.22, gap=0.12, da=None):
        """`pick(bay, facet)` gives a code or None. Facets: 0 and 6 upper chamfers, 1 and 5 sides,
        2 and 4 lower chamfers, 3 bottom, 7 top."""
        skin(geo, self.loft, -inset, 2, MACHINERY)
        zs = np.linspace(self.length - gap, gap, bays + 1)
        seams = [seam(z, [0] * 4) for z in zs]

        def spec(bay, facet):
            code = pick(bay, facet)
            if code is None:
                return None
            return style(code, 0.10 + 0.10 * rng.random(), float(np.clip(rng.normal(0.5, 0.2), 0, 1)))

        panel_grid(geo, self.loft, seams, range(8), spec, gap=gap, da=da, db=None)
        return self

    def strip(self, geo, facet, z0, z1, width=0.35, emit=1.0, code=STRIP, share=0.5, height=0.34):
        surface = self.loft
        e = 1e-3
        mid = np.array([(z0 + z1) / 2])
        size = np.linalg.norm(surface.points(mid, np.array([facet + share + e]))
                              - surface.points(mid, np.array([facet + share - e]))) / (2 * e)  # fmt: skip
        half = (width / 2 + 0.12) / size
        plate(geo, surface, [(z0, facet + share - half), (z1, facet + share - half), (z1, facet + share + half),
                             (z0, facet + share + half)],
              [(0, -0.1, 0), (0, height, 0.4), (0.10, height, 0.4), (0.12, height - 0.12, 0)], RUBBER, emit=emit,
              fill_code=code)  # fmt: skip


def strip_plate(geo, surface, polygon, height=0.34, frame=0.12, emit=1.0, code=STRIP, da=None, db=None):
    """Neon strip of any outline, at the scale of stations."""
    plate(geo, surface, polygon,
          [(0, -0.1, 0), (0, height, 0.4), (frame * 0.8, height, 0.4), (frame, height - 0.12, 0)], RUBBER, emit=emit,
          fill_code=code, da=da, db=db)  # fmt: skip


def drum(geo, m, radius, breaks, sectors, pick, rng, inset=0.35, gap=0.10, step=None, sides=32, caps=True):
    """Cylindrical module around the z axis of `m`, plated between the breaks.

    `radius` is a number or a function of z; `pick(ring, sector)` gives a code or None.
    """
    shape = Tube(radius, m)
    z0, z1 = breaks[0], breaks[-1]
    count = 2 if not callable(radius) else 14
    section = [(z, float(shape.radius(np.array([z]))[0]) - inset) for z in np.linspace(z0, z1, count)]
    lathe(geo, [(z, max(r, 0.01)) for z, r in section], m, sides, MACHINERY, cap=(caps, caps))
    r_mid = float(np.max(shape.radius(np.linspace(z0, z1, 9))))
    shift = math.degrees(gap / r_mid)
    turn = 360 / sectors
    for ring in range(len(breaks) - 1):
        for sector in range(sectors):
            code = pick(ring, sector)
            if code is None:
                continue
            b0, b1 = sector * turn + shift, (sector + 1) * turn - shift
            a0, a1 = breaks[ring] + gap, breaks[ring + 1] - gap
            plate(geo, shape, [(a0, b0), (a1, b0), (a1, b1), (a0, b1)],
                  profile(0.10 + 0.12 * rng.random(), 0.045, base=-0.3, support=0), code,
                  da=step, db=360 / sides, tone=float(np.clip(rng.normal(0.5, 0.2), 0, 1)))  # fmt: skip
    return shape


def ring_light(geo, m, radius, z, width=0.35, sides=32, emit=1.0, code=STRIP, proud=0.35):
    """Neon hoop around a drum."""
    r, w = radius + proud, width / 2
    lathe(geo, [(z - w - 0.25, radius - 0.3), (z - w - 0.22, r), (z - w, r), (z - w, r - 0.12), (z + w, r - 0.12), (z + w, r),
                (z + w + 0.22, r), (z + w + 0.25, radius - 0.3)], m, sides,
          codes=[RUBBER, RUBBER, RUBBER, code, RUBBER, RUBBER, RUBBER], emit=[0, 0, 0, emit, emit, 0, 0, 0],
          cap=(False, False))  # fmt: skip


def truss(geo, p, q, width, bays, chord=0.32, brace=0.18, code=BARE, up=(0, 1, 0), sides=5):
    """Square lattice girder."""
    p, q = vec(*p), vec(*q)
    m = look(p, q - p, up)
    length = float(np.linalg.norm(q - p))
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    h = width / 2

    def at(corner, z):
        return m[:3, :3] @ np.array([corner[0] * h, corner[1] * h, z]) + m[:3, 3]

    for corner in corners:
        pipe(geo, [at(corner, 0), at(corner, length)], chord, sides, code)
    for i in range(bays):
        z0, z1 = length * i / bays, length * (i + 1) / bays
        for j in range(4):
            c0, c1 = corners[j], corners[(j + 1) % 4]
            if i % 2 == j % 2:
                c0, c1 = c1, c0
            _rod(geo, at(c0, z0), at(c1, z1), brace, code)
            _rod(geo, at(c0, z0), at(c1, z0), brace, SECONDARY)


def _rod(geo, p, q, radius, code):
    d = unit(q - p)
    side = unit(np.cross(d, (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0)))
    middle = (p + q) / 2
    slab(geo, (radius * 2, radius * 2, float(np.linalg.norm(q - p))), matrix(middle, side, np.cross(d, side), d), code)


def lid(geo, m, z, radius, rng, code=SECONDARY, sides=32, boxes=5, direction=1):
    """Stepped cover on the end of a drum, with equipment on it. `direction` is the outward sign."""
    d, r = direction, radius
    lathe(geo, [(z - d * 0.2, r), (z + d * 0.5, r * 0.97), (z + d * 0.6, r * 0.93), (z + d * 0.6, r * 0.70), (z + d * 1.3, r * 0.64),
                (z + d * 1.3, 0.0)], m, sides, codes=[BARE, BARE, code, PRIMARY, code], wear=[0, 1, 1, 0, 1, 0],
          cap=(False, False), tone=0.45)  # fmt: skip
    for i in range(boxes):
        t = 2 * math.pi * (i + rng.uniform(-0.2, 0.2)) / max(boxes, 1)
        size = r * rng.uniform(0.10, 0.20)
        at = m @ move(math.cos(t) * r * 0.81, math.sin(t) * r * 0.81, z + d * (0.6 + size * 0.3)) @ rotate_z(t)
        box(geo, (size, size * 1.5, size * 0.7), at, size * 0.08, (SECONDARY, PRIMARY, BARE)[i % 3])


def rotate_z(angle):
    m = np.eye(4)
    m[0, 0] = m[1, 1] = math.cos(angle)
    m[1, 0] = math.sin(angle)
    m[0, 1] = -m[1, 0]
    return m


def dish(geo, position, direction, radius, code=PRIMARY):
    """Parabolic antenna on a stub."""
    m = look(position, direction)
    r = radius
    section = [(-0.30 * r, 0.06 * r), (-0.10 * r, 0.52 * r), (0.16 * r, 0.96 * r), (0.20 * r, 1.0 * r), (0.21 * r, 0.96 * r),
               (-0.02 * r, 0.52 * r), (-0.12 * r, 0.0)]  # fmt: skip
    lathe(geo, section, m, 20, codes=[SECONDARY, SECONDARY, BARE, BARE, code, code], cap=(True, False), wear=[0, 0, 0.6, 1, 0.6, 0, 0])
    tip = m @ np.array([0, 0, 0.62 * r, 1])
    for t in (0.5, 2.6, 4.7):
        foot = m @ np.array([math.cos(t) * 0.7 * r, math.sin(t) * 0.7 * r, 0.04 * r, 1])
        _rod(geo, foot[:3], tip[:3], 0.02 * r, BARE)
    box(geo, (0.14 * r, 0.14 * r, 0.18 * r), look(tip[:3], direction), 0.02 * r, SECONDARY)
    base = m @ np.array([0, 0, -0.65 * r, 1])
    _rod(geo, base[:3], (m @ np.array([0, 0, -0.2 * r, 1]))[:3], 0.07 * r, BARE)


def radiator(geo, m, length, width, cells, code=LENS, frame=SECONDARY, foil=False):
    """Flat panel with a frame, cells on both faces; it lies in the x-z plane of `m`."""
    prism(geo, [(-length / 2, -width / 2), (length / 2, -width / 2), (length / 2, width / 2), (-length / 2, width / 2)],
          0.5, m, 0.08, frame)  # fmt: skip
    pitch = (length - 0.8) / cells
    for side in (1, -1):
        face = Plane(m @ (np.eye(4) if side > 0 else matrix(vec(0, 0, 0), vec(-1, 0, 0), vec(0, -1, 0), vec(0, 0, 1))))
        for i in range(cells):
            a0 = -length / 2 + 0.4 + pitch * i + 0.10
            for j in (-1, 1):
                b0, b1 = (0.12, width / 2 - 0.4) if j > 0 else (-width / 2 + 0.4, -0.12)
                plate(geo, face, [(a0, b0), (a0 + pitch - 0.2, b0), (a0 + pitch - 0.2, b1), (a0, b1)],
                      [(0, 0.2, 0), (0, 0.36, 0.5), (0.05, 0.40, 0.7)], FOIL if foil else code,
                      tone=0.35 + 0.3 * ((i + (j > 0)) % 2))  # fmt: skip


def container(geo, m, rng, size=(2.6, 2.8, 8.0)):
    code = (PRIMARY, SECONDARY, ACCENT, SECONDARY, PRIMARY)[int(rng.integers(5))]
    box(geo, size, m, 0.12, code, tone=float(rng.random()))
    for z in (-size[2] * 0.32, 0.0, size[2] * 0.32):
        slab(geo, (size[0] + 0.24, size[1] + 0.24, 0.30), m @ move(0, 0, z), SECONDARY)


def robot_arm(geo, base, elbow, wrist, tool, thick=1.0):
    """Two-link manipulator with joints and a lit tool head."""
    points = [vec(*p) for p in (base, elbow, wrist, tool)]
    for i, (p, q) in enumerate(zip(points, points[1:])):
        w = thick * (0.55, 0.45, 0.28)[i]
        beam = Beam(p, q, w, w * 1.15, up=(0.3, 1, 0.2), taper=0.8)
        skin(geo, beam.loft, 0, 2, (PRIMARY, PRIMARY, SECONDARY)[i], tone=0.5)
        off = beam.m @ move(0, w * 1.25, beam.length / 2)
        slab(geo, (w * 0.5, w * 0.35, beam.length * 0.8), off, HOT if i == 0 else SECONDARY)
    for p, r in zip(points, (0.95, 0.80, 0.55, 0.0)):
        if r:
            joint = look(p, (1, 0, 0))
            r *= thick
            lathe(geo, [(-r, r * 0.8), (-r * 0.8, r), (r * 0.8, r), (r, r * 0.8)], joint, 14, ACCENT, wear=[0.8, 1, 1, 0.8])
    head = look(points[-1], points[-1] - points[-2])
    lathe(geo, [(-0.5 * thick, 0.42 * thick), (0.2 * thick, 0.5 * thick), (0.3 * thick, 0.3 * thick)], head, 10, SECONDARY)
    lathe(geo, [(0.0, 0.28 * thick), (0.32 * thick, 0.28 * thick), (0.36 * thick, 0.0)], head, 10,
          codes=[HIDDEN, LAMP], emit=[1, 1, 1], cap=(False, False))  # fmt: skip


def mast(geo, foot, height, radius=0.25, rings=3):
    x, y, z = foot
    lathe(geo, [(0, radius * 1.6), (height * 0.3, radius), (height * 0.32, radius * 0.6), (height, radius * 0.15)],
          move(x, y, z) @ UPRIGHT, 6, BARE)  # fmt: skip
    for i in range(rings):
        slab(geo, (2.2 - i * 0.5, 0.12, 0.12), move(x, y + height * (0.45 + 0.17 * i), z), SECONDARY)


def railing_lights(geo, surface, a0, a1, b, count, size=0.35, code=LAMP, emit=0.9, lift=0.05):
    for i in range(count):
        quad(geo, surface, a0 + (a1 - a0) * (i + 0.5) / count, b, size, size, code, emit, lift)
