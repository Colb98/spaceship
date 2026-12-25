"""Builds the small human machines of chapters 2 and 3, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/rescue_props.py [-- name ...]

`prop_sensor`, the buoy that strips a cloak, `prop_escape_pod`, and `prop_relay`, the measuring
station on the way to the sun of Ember Forge.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shipkit import (  # noqa: E402
    ACCENT, BARE, DECAL_ACCENT, DECAL_DARK, FOIL, HIDDEN, HOT, LAMP, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SIGNAL, STRIP, Model, Plane, Tube, bolt, box,
    decal, lathe, look, matrix, move, pipe, plate, port, prism, profile, rotate, slab, unit, vec, vent,
)  # fmt: skip
from stationkit import dish, quad, ring_light, truss, windows  # noqa: E402

UP = (0, 1, 0)


def around(count, start=0.0):
    for k in range(count):
        t = math.radians(start + 360 * k / count)
        yield k, vec(math.cos(t), 0, math.sin(t))


def rounded(geo, m, stations, sides, code=MACHINERY, inset=0.12):
    lathe(geo, [(z, max(r - inset, 0.02)) for z, r in stations], m, sides, code)


def sensor():
    """Sensor buoy, 16 m tall: a lamp head on a tripod of panels that open like a flower."""
    model = Model("prop_sensor")
    geo = model.part("hull")
    rng = np.random.default_rng(6)
    m = look((0, 0, 0), UP, (0, 0, 1))
    profile_ = [(-3.6, 1.3), (-2.8, 2.0), (-1.2, 2.5), (1.4, 2.5), (2.6, 2.0), (3.2, 1.5)]
    rounded(geo, m, profile_, 24)
    body = Tube(lambda z: np.interp(z, [p[0] for p in profile_], [p[1] for p in profile_]), m)
    for ring, (z0, z1) in enumerate(((-3.5, -2.85), (-2.75, -1.25), (0.62, 1.38), (1.45, 2.6))):
        for k in range(8):
            code = (SECONDARY, ACCENT if k % 4 == 1 else PRIMARY, PRIMARY, SECONDARY)[ring]
            plate(geo, body, [(z0, k * 45 + 1.4), (z1, k * 45 + 1.4), (z1, k * 45 + 43.6), (z0, k * 45 + 43.6)], profile(0.09, 0.02, base=-0.12, support=0), code, db=15,
                  tone=float(rng.uniform(0.3, 0.7)))  # fmt: skip
    # Emitter ring in the waist: this is what lights up in a sweep
    lathe(geo, [(-1.15, 2.3), (-1.1, 2.95), (-0.75, 3.05), (-0.62, 2.85), (0.02, 2.85), (0.15, 3.05), (0.5, 2.95), (0.55, 2.3)], m, 32, codes=[SECONDARY, BARE, RUBBER, STRIP, RUBBER, BARE, SECONDARY],
          wear=[0, 1, 1, 0, 0, 1, 1, 0], emit=[0, 0, 0, 0.9, 0.9, 0, 0, 0], cap=(False, False))  # fmt: skip
    for k, out in around(16):
        slab(geo, (0.12, 0.7, 0.4), matrix(out * 2.94 + (0, -0.3, 0), np.cross(UP, out), vec(0, 1, 0), out), SECONDARY)
    # Head: a dome of lenses under a cap, the mast on top
    lathe(geo, [(3.1, 1.55), (3.3, 1.75), (3.6, 1.75), (3.7, 1.5), (3.7, 1.25), (5.0, 1.1), (5.0, 1.45), (5.2, 1.6), (5.5, 1.5), (5.9, 0.7), (6.0, 0.3)], m, 24,
          codes=[SECONDARY, BARE, SECONDARY, SECONDARY, STRIP, SECONDARY, BARE, PRIMARY, PRIMARY, SECONDARY], wear=[0, 1, 1, 0, 0, 0, 1, 1, 0.6, 0.5, 0], emit=[0, 0, 0, 0, 0.55, 0.55, 0, 0, 0, 0, 0],
          cap=(False, True))  # fmt: skip
    for k, out in around(8, 22.5):
        pipe(geo, [out * 1.42 + (0, 3.6, 0), out * 1.36 + (0, 5.1, 0)], 0.08, 5, BARE)
    lathe(geo, [(5.9, 0.16), (8.0, 0.07)], m, 6, BARE)
    lathe(geo, [(7.95, 0.12), (8.05, 0.2), (8.3, 0.2), (8.45, 0.0)], m, 8, SIGNAL, emit=[1] * 4, cap=(False, False))
    for y, w in ((6.7, 0.9), (7.2, 0.6)):
        slab(geo, (w, 0.05, 0.05), move(0, y, 0), BARE)
        slab(geo, (0.05, 0.05, w), move(0, y + 0.2, 0), BARE)
    # Four panels: antenna on the inside, solar cells on the outside
    for k, out in around(4, 45):
        side = np.cross(UP, out)
        foot = out * 2.4 + (0, -2.3, 0)
        up = unit(out * 0.72 + (0, 0.42, 0))
        normal = np.cross(side, up)
        truss(geo, foot, foot + up * 1.6, 0.4, 2, 0.05, 0.03, sides=5)
        frame = matrix(foot + up * 3.4, side, normal, up)
        prism(geo, [(-1.9, -0.8), (-1.1, -1.55), (1.3, -1.55), (2.0, -0.6), (2.0, 0.6), (1.3, 1.55), (-1.1, 1.55), (-1.9, 0.8)], 0.16, frame, 0.03, PRIMARY)
        for s in (1, -1):
            face = Plane(frame @ move(0, s * 0.08, 0) @ (np.eye(4) if s > 0 else rotate("z", 180)))
            for i in range(3):
                for j in (-1, 1):
                    a, b0, b1 = -1.0 + i * 0.8, (0.06 if j > 0 else -1.36), (1.36 if j > 0 else -0.06)
                    plate(geo, face, [(a, b0), (a + 0.72, b0), (a + 0.72, b1), (a, b1)], [(0, -0.01, 0), (0, 0.03, 0.5), (0.02, 0.045, 0.6)], LENS if s > 0 else SECONDARY, tone=0.4)
            if s < 0:
                quad(geo, face, 1.62, 0, 0.9, 0.12, STRIP, 0.8, 0.02)
        pipe(geo, [out * 2.5 + (0, -0.9, 0), foot + up * 2.4 + normal * 0.1], 0.07, 5, BARE)
    # Tail: battery, thrusters, trailing aerial
    lathe(geo, [(-3.5, 1.2), (-3.9, 1.35), (-5.6, 1.35), (-6.0, 1.0), (-6.1, 0.5), (-6.6, 0.4)], m, 18, codes=[SECONDARY, FOIL, SECONDARY, SECONDARY, BARE], wear=[0, 0.8, 0.8, 0.8, 0.5, 0.5])
    lathe(geo, [(-6.5, 0.1), (-8.0, 0.03)], m, 5, BARE)
    for k, out in around(4):
        box(geo, (0.6, 0.8, 0.5), matrix(out * 1.5 + (0, -4.7, 0), np.cross(UP, out), vec(0, 1, 0), out), 0.05, SECONDARY)
        for y in (-4.45, -4.95):
            lathe(geo, [(0, 0.09), (0.28, 0.18), (0.28, 0.15), (0.06, 0.07)], look(out * 1.75 + (0, y, 0), out), 8, HOT, cap=(True, True))
    for angle in (90, 270):
        decal(geo, body, -2.0, angle, 1.7, 0.85, "05", DECAL_DARK, lift=0.11, steps=(3, 2))
        decal(geo, body, 1.0, angle, 1.9, 0.62, "notes_b", DECAL_DARK, lift=0.11, steps=(3, 1))
    model.point("beacon_top", (0, 8.2, 0), UP, 0.4)
    model.point("light_sweep", (0, -0.3, 0), UP, 90)
    model.point("smoke_hull", (0, 2, 2), (0, 0.4, 1))
    model.finish(ao_distance=1.8)


def escape_pod():
    """Escape pod, 9 m: a fat white capsule with orange bands, a window and a bright beacon."""
    model = Model("prop_escape_pod")
    geo = model.part("hull")
    rng = np.random.default_rng(77)
    m = np.eye(4)
    stations = [(-3.0, 2.2), (-2.4, 2.6), (-1.4, 2.8), (1.2, 2.8), (2.4, 2.5), (3.3, 1.8), (3.8, 1.2)]
    rounded(geo, m, stations, 28)
    body = Tube(lambda z: np.interp(z, [p[0] for p in stations], [p[1] for p in stations]), m)
    for ring, (z0, z1) in enumerate(((-2.95, -2.45), (-2.38, -1.42), (-1.34, -0.72), (-0.64, 1.14), (1.22, 2.36), (2.44, 3.26))):
        n = 6 if ring != 3 else 4
        for k in range(n):
            w = 360 / n
            code = (SECONDARY, PRIMARY, ACCENT, PRIMARY, PRIMARY, ACCENT)[ring]
            shift = 45 if ring == 3 else 30
            plate(geo, body, [(z0, k * w + shift + 1.0), (z1, k * w + shift + 1.0), (z1, (k + 1) * w + shift - 1.0), (z0, (k + 1) * w + shift - 1.0)], profile(0.09, 0.03, base=-0.12, support=0), code,
                  db=90 / 7, tone=float(np.clip(rng.normal(0.6, 0.15), 0, 1)))  # fmt: skip
    # Nose: a round window with somebody's light behind it
    lathe(geo, [(3.2, 1.95), (3.75, 1.6), (4.05, 1.55), (4.15, 1.4), (4.15, 1.12), (3.95, 1.05)], m, 24, codes=[SECONDARY, SECONDARY, BARE, BARE, RUBBER], wear=[0, 0.5, 1, 1, 1, 0], cap=(False, False))
    lathe(geo, [(3.86, 1.1), (4.0, 0.85), (4.08, 0.0)], m, 20, codes=[LAMP, LAMP], emit=[0.12, 0.22, 0.4], cap=(False, False))
    for k in range(8):
        t = 2 * math.pi * (k + 0.5) / 8
        bolt(geo, look((math.cos(t) * 1.27, math.sin(t) * 1.27, 4.14), (0, 0, 1)) @ rotate("x", 90), 0.07, 0.05)
    # Hatch on top with a wheel, lettering beside it
    deck = body.frame(0.25, 90, 0.0)
    lathe(geo, [(0.0, 1.0), (0.2, 1.0), (0.26, 0.94), (0.26, 0.74), (0.18, 0.7), (0.18, 0)], deck @ rotate("x", -90), 24, codes=[SECONDARY, BARE, ACCENT, RUBBER, PRIMARY], wear=[0, 1, 1, 0.5, 0, 0], cap=(False, False))
    for k in range(3):
        slab(geo, (0.9, 0.07, 0.09), deck @ move(0, 0.34, 0) @ rotate("y", 60 * k), BARE)
    lathe(geo, [(0.2, 0.10), (0.4, 0.10), (0.42, 0.0)], deck @ rotate("x", -90), 8, BARE)
    for angle, turn in ((0, 90), (180, -90)):
        decal(geo, body, 0.28, angle, 2.6, 1.3, "rescue", DECAL_ACCENT, turn=turn, lift=0.11, steps=(2, 3))
        decal(geo, body, -1.9, angle, 1.2, 0.6, "07", DECAL_DARK, turn=turn, lift=0.11, steps=(1, 2))
        window = body.frame(1.78, angle + (28 if angle == 0 else -28), 0.06)
        port(geo, window, 0.42, BARE, depth=0.10, height=0.12, sides=16, light=LAMP)
    for z in (-0.68, 1.18):  # neon in the joints on both sides of the lettering
        lathe(geo, [(z - 0.13, 2.7), (z - 0.12, 2.93), (z - 0.055, 2.93), (z - 0.055, 2.88), (z + 0.055, 2.88), (z + 0.055, 2.93), (z + 0.12, 2.93), (z + 0.13, 2.7)], m, 32,
              codes=[RUBBER, RUBBER, RUBBER, STRIP, RUBBER, RUBBER, RUBBER], emit=[0, 0, 0, 0.8, 0.8, 0, 0, 0], cap=(False, False))  # fmt: skip
    # Skids and grab rails
    for x in (-1.5, 1.5):
        pipe(geo, [(x, -2.2, 2.4), (x, -3.05, 2.0), (x, -3.1, -1.9), (x, -2.3, -2.5)], 0.13, 7, BARE, smooth=1)
        for z in (1.2, -1.1):
            pipe(geo, [(x * 0.8, -2.4, z), (x, -3.05, z)], 0.09, 6, SECONDARY)
        pipe(geo, [(x * 0.95, 2.35, 1.6), (x * 1.0, 2.85, 1.3), (x * 1.0, 2.9, -0.9), (x * 0.95, 2.4, -1.2)], 0.05, 6, ACCENT, smooth=1)
    # Tail: heat shield, one engine, four small ones, the folded chute box
    lathe(geo, [(-2.9, 2.35), (-3.3, 2.5), (-3.5, 2.45), (-3.6, 2.2), (-3.5, 1.4), (-3.3, 1.2)], m, 28, codes=[SECONDARY, BARE, SECONDARY, HOT, SECONDARY], wear=[0, 1, 1, 1, 0, 0], cap=(False, True))
    lathe(geo, [(-3.3, 0.6), (-3.9, 0.8), (-4.6, 1.15), (-4.65, 1.05), (-4.0, 0.62), (-3.7, 0.5)], m, 20, codes=[SECONDARY, HOT, BARE, HOT, HOT], wear=[0, 0.6, 1, 1, 0, 0], cap=(False, False))
    lathe(geo, [(-3.75, 0.62), (-3.95, 0.55), (-3.9, 0.0)], m, 16, codes=[HIDDEN, MACHINERY], cap=(False, False))
    for k in range(4):
        t = math.radians(45 + 90 * k)
        at = vec(math.cos(t) * 1.75, math.sin(t) * 1.75, -3.45)
        lathe(geo, [(0, 0.2), (0.35, 0.34), (0.35, 0.28), (0.1, 0.16)], look(at, (0, 0, -1)), 10, HOT, cap=(True, True))
    # Beacon on a stalk, and lamps
    lathe(geo, [(0, 0.34), (0.3, 0.3), (0.35, 0.16), (1.15, 0.12), (1.2, 0.26), (1.3, 0.28), (1.35, 0.2)], look((0, 2.7, -1.9), UP, (0, 0, 1)), 12, codes=[SECONDARY, SECONDARY, BARE, SECONDARY, SECONDARY, SECONDARY],
          wear=[0, 1, 0.5, 0.5, 1, 1, 0])  # fmt: skip
    lathe(geo, [(1.33, 0.24), (1.6, 0.27), (1.85, 0.16), (1.92, 0)], look((0, 2.7, -1.9), UP, (0, 0, 1)), 12, SIGNAL, emit=[1] * 4, cap=(False, False))
    pipe(geo, [(0.5, 2.6, -2.1), (0.62, 4.0, -2.4)], 0.03, 5, BARE)
    for x in (-1.15, 1.15):
        lathe(geo, [(-0.1, 0.17), (0.12, 0.2), (0.14, 0.14), (0.1, 0.13), (0.13, 0)], look((x, -1.35, 3.5), (0, -0.1, 1)), 10, codes=[SECONDARY, BARE, RUBBER, LAMP], emit=[0, 0, 0, 0.7, 1], cap=(True, False))
    model.point("beacon_top", (0, 4.5, -1.9), UP, 0.5)
    model.point("light_window", (0, 0, 5), (0, 0, 1), 14)
    model.point("smoke_hull", (0, 2.4, 0), UP)
    model.finish(ao_distance=1.3)


def relay():
    """Relay, 34 m: instruments that hide from the sun behind a shield of tiles. +Z faces the sun."""
    model = Model("prop_relay")
    geo = model.part("hull")
    rng = np.random.default_rng(55)
    m = np.eye(4)
    # Heat shield: a dished hexagon of white tiles, scorched towards the middle
    pitch = 4.05
    for q in range(-2, 3):
        for r in range(max(-2, -q - 2), min(2, -q + 2) + 1):
            x, y = pitch * 0.866 * q, pitch * (r + q / 2)
            d = math.hypot(x, y)
            at = vec(x, y, 7.4 - 0.036 * d * d)
            tile = look(at, (x * 0.07, y * 0.07, 1), UP)
            hexagon = [(math.sin(a) * 2.24, math.cos(a) * 2.24) for a in np.arange(6) * math.pi / 3]
            burnt = rng.random() < 0.95 - d / 7
            prism(geo, hexagon, 0.42, tile @ rotate("x", 90), 0.10, HOT if burnt else PRIMARY, tone=float(rng.uniform(0.35, 0.8)))
    for k in range(6):
        t = math.pi * k / 3
        out = vec(math.cos(t), math.sin(t), 0)
        pipe(geo, [out * 1.6 + (0, 0, 2.4), out * 5.0 + (0, 0, 5.6), out * 8.6 + (0, 0, 3.7)], 0.16, 6, BARE)
        pipe(geo, [out * 8.6 + (0, 0, 3.7), vec(math.cos(t + math.pi / 3), math.sin(t + math.pi / 3), 0) * 8.6 + (0, 0, 3.7)], 0.13, 6, BARE)
    # Body in its shadow
    stations = [(-7.0, 1.6), (-6.2, 2.2), (-0.6, 2.2), (0.4, 1.9), (3.0, 1.5)]
    rounded(geo, m, stations, 24)
    body = Tube(lambda z: np.interp(z, [p[0] for p in stations], [p[1] for p in stations]), m)
    for ring, (z0, z1) in enumerate(((-6.9, -6.25), (-6.15, -4.3), (-3.3, -0.65), (0.45, 2.8))):
        for k in range(6):
            code = (SECONDARY, PRIMARY, ACCENT if k == 1 else PRIMARY, FOIL)[ring]
            plate(geo, body, [(z0, k * 60 + 1.2), (z1, k * 60 + 1.2), (z1, k * 60 + 58.8), (z0, k * 60 + 58.8)], profile(0.08, 0.02, base=-0.12, support=0), code, db=15, tone=float(rng.uniform(0.3, 0.8)))
    ring_light(geo, m, 2.16, -3.8, 0.22, 28, proud=0.2)
    windows(geo, body, [(-3.8 + d, b) for b in range(0, 360, 20) for d in (0.62, -0.62)], rng, 0.22, 0.22, 0.05, 0.6)
    # Radiators edge-on to the sun, booms with instruments
    for s in (1, -1):
        truss(geo, (s * 2.0, 0, -2.0), (s * 13.5, 0, -2.0), 0.9, 9, 0.09, 0.05, sides=5)
        prism(geo, [(-2.6, 3.4), (1.6, 3.4), (1.0, 11.6), (-2.6, 11.6)] if s > 0 else [(-2.6, -3.4), (1.6, -3.4), (1.0, -11.6), (-2.6, -11.6)], 0.14, move(0, 1.0, -2.8), 0.03, SECONDARY)
        for i in range(5):
            face = Plane(move(0, 1.08, -2.8))
            b = s * (3.7 + i * 1.6)
            lo, hi = min(b, b + s * 1.48), max(b, b + s * 1.48)
            plate(geo, face, [(-2.4, lo), (0.9, lo), (0.9, hi), (-2.4, hi)], [(0, -0.01, 0), (0, 0.05, 0.5), (0.03, 0.07, 0.6)], LENS, tone=0.3 + 0.1 * i)
        box(geo, (1.2, 1.4, 2.2), move(s * 14.0, 0, -2.0), 0.14, PRIMARY)
        lathe(geo, [(-0.3, 0.5), (0.3, 0.5), (0.4, 0.42), (0.4, 0.3), (0.1, 0.25), (0.1, 0)], look((s * 14.0, 0, -0.8), (0, 0, 1)), 12, codes=[BARE, SECONDARY, SECONDARY, RUBBER, LENS], cap=(True, False))
        lathe(geo, [(0, 0.16), (0.2, 0.16), (0.3, 0)], look((s * 14.6, 0, -2.0), (s, 0, 0)), 8, SIGNAL, emit=[1, 1, 1], cap=(False, False))
    dish(geo, (0, 6.4, -6.6), (0, 0.55, -0.83), 3.4)
    pipe(geo, [(0, 1.8, -4.8), (0, 4.4, -5.0)], 0.3, 8, BARE)
    dish(geo, (0, -4.6, -5.2), (0.2, -0.75, -0.6), 1.9, SECONDARY)
    pipe(geo, [(0, -1.8, -4.6), (0, -3.6, -4.6)], 0.2, 8, BARE)
    for t in (0.6, 2.5, 3.8, 5.6):
        out = vec(math.cos(t), math.sin(t), 0)
        pipe(geo, [out * 2.0 + (0, 0, -6), out * 7.5 + (0, 0, -13)], 0.07, 5, BARE)
    vent(geo, body.frame(-5.2, 90, 0.08), 1.1, 1.4, 5, SECONDARY, BARE, height=0.12)
    decal(geo, body, -1.95, 60, 1.6, 0.8, "03", DECAL_DARK, turn=90, lift=0.10, steps=(2, 3))
    decal(geo, body, -1.95, 240, 2.0, 1.0, "danger", DECAL_ACCENT, turn=90, lift=0.10, steps=(2, 3))
    model.point("beacon_top", (14.7, 0, -2.0), (1, 0, 0), 0.4)
    model.point("beacon_side", (-14.7, 0, -2.0), (-1, 0, 0), 0.4)
    model.point("smoke_hull", (0, 2.4, -3), UP)
    model.finish(ao_distance=2.4)


MODELS = {"prop_sensor": sensor, "prop_escape_pod": escape_pod, "prop_relay": relay}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
