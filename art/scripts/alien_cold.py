"""Builds the machines of the cold fleet in chapter 2, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_cold.py [-- name ...]

`alien_jammer`, a mast that drowns every signal, with three dishes on arms and its core in a cage
below, and `alien_watcher`, a lantern fish with a searchlight. Zones: Jammer.ts and Watcher.ts in
src/gameplay/enemies.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Sweep, core, maw, pores, rib, seam_light, shells  # noqa: E402
from forgekit import Sheet  # noqa: E402
from icekit import armour, block, fin, icicle, rime, sail, spear  # noqa: E402
from shipkit import (  # noqa: E402
    BARE, ENGINE, HEART, HIDDEN, HORN, LENS, MACHINERY, PRIMARY, RUBBER, SECONDARY, SHELL, SINEW, STRIP, Model, lathe, look, move, pipe,
    plate, rotate, unit, vec,
)  # fmt: skip

UP = (0, 1, 0)


def jammer():
    model = Model("alien_jammer")
    hull = model.part("hull")
    rng = np.random.default_rng(41)
    axis = look((0, 0, 0), UP, (0, 0, 1))  # local z is up

    # Mast: a bulb below, a stack of insulators with light between them, a hub, a spire
    foot = Sweep([((0, -29, 0), 4.2, 4.2), ((0, -25, 0), 6.6, 6.6), ((0, -19, 0), 8.0, 8.0), ((0, -13, 0), 6.8, 6.8), ((0, -10, 0), 5.6, 5.6)], up=(0, 0, 1), keel=1.0)
    core(hull, foot, 18, 7, 0.92, code=MACHINERY)
    armour(hull, foot, [0.98, 0.70, 0.42, 0.12], 10, rng, thick=0.4, rise=0.7, frost=0.4)
    section, codes, glow = [(-11, 5.0)], [], [0.0]
    for i in range(9):
        z, r = -10 + i * 3.0, 7.7 - 0.22 * i + 0.5 * (i % 2)
        section += [(z, 4.6), (z + 0.5, r), (z + 1.0, r + 0.25), (z + 1.5, r - 0.1), (z + 1.9, 4.6), (z + 2.95, 4.5)]
        codes += [SINEW, SHELL, BARE, SHELL, SECONDARY, STRIP]
        glow += [0, 0, 0, 0, 0.55, 0.55]
    lathe(hull, section, axis, 22, codes=codes[: len(section) - 1], wear=[0, *([0, 0.6, 1, 0.6, 0, 0] * 9)], emit=glow, cap=(True, True), tone=0.5)
    for k in range(6):  # rods that hold the stack together
        t = 2 * math.pi * (k + 0.5) / 6
        pipe(hull, [(math.cos(t) * 7.9, -12, math.sin(t) * 7.9), (math.cos(t) * 7.2, 17, math.sin(t) * 7.2)], 0.45, 6, BARE)
    lathe(hull, [(16, 5), (17, 8.2), (18.4, 9.0), (20, 9.0), (20.4, 8.3), (23.6, 8.3), (24, 9.0), (25.6, 9.0), (27, 8.0), (28, 5)], axis, 24,
          codes=[SECONDARY, SECONDARY, SHELL, SECONDARY, MACHINERY, SECONDARY, SHELL, PRIMARY, SECONDARY], wear=[0, 0.5, 1, 1, 0, 0, 1, 1, 0.5, 0], cap=(False, True), tone=0.55)  # fmt: skip
    lathe(hull, [(21.5, 8.4), (22, 8.6), (22.5, 8.4)], axis, 24, STRIP, emit=[0.3, 0.8, 0.3], cap=(False, False))
    spire = Sweep([((0, 27, 0), 5.4, 5.4), ((0, 32, 0), 4.6, 4.6), ((0, 39, 0), 2.6, 2.6), ((0, 46, 0), 1.0, 1.0), ((0, 53, 0), 0.2, 0.2)], up=(0, 0, 1), keel=1.0)
    core(hull, spire, 12, 7, 0.9, code=MACHINERY)
    armour(hull, spire, [0.62, 0.42, 0.22, 0.02], 8, rng, thick=0.32, rise=0.6, frost=0.5)
    for z, r in ((38, 5.0), (42, 3.8), (45.5, 2.6)):  # antenna rings
        lathe(hull, [(z - 0.25, r), (z, r + 0.35), (z + 0.25, r), (z, r - 0.35), (z - 0.25, r)], axis, 20, codes=[SECONDARY, STRIP, STRIP, SECONDARY], emit=[0, 0.3, 0.7, 0.3, 0], cap=(False, False))
        for k in range(3):
            t = 2 * math.pi * k / 3 + z
            pipe(hull, [(math.cos(t) * r, z, math.sin(t) * r), (0, z + 0.6, 0)], 0.16, 5, BARE)
    for k in range(3):
        t = math.radians(90 + 120 * k + 60)
        d = vec(math.cos(t), 0, math.sin(t))
        fin(hull, d * 4.2 + (0, 27.5, 0), d * 13 + (0, 43, 0), 5, 1.0, rng)
        fin(hull, d * 6.8 + (0, -16, 0), d * 14 + (0, -27, 0), 6, 1.2, rng)

    # Three arms, each with a dish that turns about its own axis
    for i, (x, z) in enumerate(((0, 38), (33, -19), (-33, -19))):
        d = unit(vec(x, 0, z))
        side = np.cross(UP, d)
        name = f"dish_{i + 1}"
        for y0, y1, y2, w in ((25.0, 28.6, 24.0, 1.5), (19.2, 17.0, 20.4, 1.2)):
            path = [d * 6.5 + (0, y0, 0), d * 14 + (0, y1, 0), d * 23 + (0, y1 * 0.6 + y2 * 0.4, 0), d * 31.5 + (0, y2, 0)]
            limb = Sweep([(p, w * (1 - 0.12 * j), w * (1.25 - 0.12 * j)) for j, p in enumerate(path)], keel=0.85)
            core(hull, limb, 8, 7, 0.9, code=MACHINERY)
            shells(hull, limb, [0.0, 0.27, 0.54, 0.80, 1.0], count=10, flare=0.16, rng=rng, glow=True, end=False, code=SECONDARY)
            if y0 < 22:
                for k in range(5):
                    p = limb.centre(0.2 + 0.16 * k)[0]
                    icicle(hull, p - (0, w * 0.8, 0), (0, -1, 0.04), float(rng.uniform(1.6, 4.2)), 0.34, rng)
        for k in range(3):
            a = d * (11.5 + 7 * k)
            for q in (0.9, -0.9):
                pipe(hull, [a + side * q + (0, 26.8 - k * 0.5, 0), a + d * 3.4 + side * q * 0.4 + (0, 18.4 + 0.3 * k, 0)], 0.28, 5, BARE)
        pipe(hull, [(0, 46, 0), d * 12 + (0, 34.5, 0), d * 30.5 + (0, 24.6, 0)], 0.2, 5, SINEW, smooth=1)
        rime(hull, limb, [(0.35, 0.25)], rng, 1.3, 1.0)
        hub = look(d * 31 + (0, 22, 0), d)
        lathe(hull, [(-2.4, 1.6), (-1.6, 2.9), (0.8, 3.1), (1.2, 2.7), (1.2, 1.5), (0.6, 1.3), (0.6, 0)], hub, 14, codes=[SECONDARY, SHELL, BARE, SECONDARY, RUBBER, MACHINERY], wear=[0, 0.6, 1, 1, 0.5, 0, 0],
              cap=(True, False))  # fmt: skip
        dish(model.part(name), look(d * 38 + (0, 22, 0), d), rng)
        model.pivot(name, d * 38 + (0, 22, 0))
        model.point(f"smoke_{name}", d * 33 + (0, 24, 0), d + (0, 0.6, 0), 3)

    # Cage and core
    middle = vec(0, -34, 0)
    for k in range(6):
        t = 2 * math.pi * k / 6
        out = vec(math.cos(t), 0, math.sin(t))
        rib(hull, [out * 5.4 + (0, -23.5, 0), out * 10.2 + (0, -28.0, 0), out * 11.2 + (0, -36.0, 0), out * 6.0 + (0, -46.5, 0)], 1.25, 1.0, rng, breaks=4, count=8, up=out, code=SHELL, glow=True)
        icicle(hull, out * 7.4 + (0, -44, 0), (0, -1, 0), float(rng.uniform(2, 5)), 0.4, rng)
    heart = model.part("core")
    m = look(middle, UP, (0, 0, 1))
    lathe(heart, [(-7.2 * math.cos(t), 7.2 * math.sin(t)) for t in np.linspace(0.03, math.pi - 0.03, 12)], m, 22, HEART, emit=[1] * 12, cap=(False, False))
    lathe(heart, [(6.4, 3.0), (8.5, 3.4), (11.0, 3.0), (11.0, 0)], m, 14, codes=[SINEW, SECONDARY, SECONDARY], cap=(False, False))
    for turn in (0, 90):
        lathe(heart, [(-0.7, 7.7), (-0.5, 8.5), (0.5, 8.5), (0.7, 7.7), (0, 7.2), (-0.7, 7.7)], m @ rotate("x", 90) @ rotate("y", turn), 26, codes=[SHELL, SECONDARY, SHELL, SINEW, SINEW], wear=[0, 1, 1, 0, 0, 0],
              cap=(False, False))  # fmt: skip
    model.pivot("core", middle)
    shutter = model.part("core_shutter")

    def shell(a, b):
        t, f = np.radians(a), np.radians(b)
        return np.stack([np.sin(t) * np.cos(f), np.cos(t), np.sin(t) * np.sin(f)], -1) * 9.5 + middle

    lid = Sheet(shell, lambda p: p - middle, (0.1, 0.1))
    for k in range(6):
        b = 30 + 60 * k
        for a0, a1, high, code in ((30, 88, 0.0, SECONDARY), (84, 150, 0.35, PRIMARY if k % 2 else SECONDARY)):
            outline = [(a0, b - 20), (a0, b + 20), (a1 - 12, b + 24), (a1, b + 11), (a1, b - 11), (a1 - 12, b - 24)]
            plate(shutter, lid, outline, [(0, -0.7, 0), (0, 0.25 + high, 0.6), (0.3, 0.6 + high, 1), (0.9, 0.6 + high, 0)], SHELL, fill_code=code, da=15, db=15, tone=float(rng.uniform(0.3, 0.7)))
    model.pivot("core_shutter", middle)
    model.point("muzzle_top", (0, 40, 0), UP, 2)
    model.point("smoke_core", middle + (0, 8, 0), UP, 5)
    model.point("smoke_hull", (0, 28, 0), UP, 4)
    model.point("light_core", middle, (0, -1, 0), 60)
    for part, geo in model.parts.items():
        print(f"    {part:<18}{geo.triangles():>7}")
    model.finish(ao_distance=7, ao_samples=64, spill=0.8)


def dish(geo, m, rng):
    """Bowl of 11 m that throws noise: rings of light, petals of ice, a needle in the middle."""
    lathe(geo, [(-5.8, 1.5), (-5.4, 2.6), (-3.8, 5.4), (-1.4, 8.4), (0.8, 10.0), (1.6, 10.3), (1.5, 9.5), (-0.6, 7.8), (-2.6, 5.0), (-3.6, 2.4), (-3.8, 0)], m, 28,
          codes=[SECONDARY, SECONDARY, SHELL, SECONDARY, BARE, SHELL, SECONDARY, SECONDARY, SECONDARY, SHELL], wear=[0, 0.6, 0, 0, 1, 1, 1, 0, 0, 0, 0], cap=(True, False), tone=0.45)  # fmt: skip
    for r, z in ((8.7, 0.62), (6.4, -1.45), (3.8, -2.9)):
        lathe(geo, [(z - 0.2, r - 0.3), (z + 0.28, r), (z + 0.1, r + 0.3), (z - 0.4, r), (z - 0.2, r - 0.3)], m, 28, codes=[STRIP, STRIP, HIDDEN, HIDDEN], emit=[0.25, 0.8, 0.25, 0, 0], cap=(False, False))
    for k in range(8):  # ribs behind the bowl
        t = 2 * math.pi * k / 8
        out = vec(math.cos(t), math.sin(t), 0)
        a, b, c = (m[:3, :3] @ (out * r + (0, 0, z)) + m[:3, 3] for r, z in ((2.2, -5.4), (7.6, -3.2), (10.9, 1.4)))
        rib(geo, [a, a * 0.4 + b * 0.6, b * 0.5 + c * 0.5, c], 0.42, 0.62, rng, breaks=2, count=6, up=m[:3, :3] @ out, code=SHELL)
        if k % 2 == 0:
            tip = m[:3, :3] @ (out * 13.4 + (0, 0, 5.6)) + m[:3, 3]
            sail(geo, c - (m[:3, :3] @ out) * 0.6, tip, 4.2, 0.7, rng, levels=3, sweep=np.cross(tip - c, m[:3, :3] @ out + 0.01))
    lathe(geo, [(-3.8, 1.5), (-1.2, 0.9), (-1.0, 1.3), (0.2, 1.2), (0.4, 0.5), (4.6, 0.35), (4.8, 0.9), (5.4, 0.9), (5.6, 0.3)], m, 12, codes=[SECONDARY, SHELL, SHELL, BARE, BARE, SECONDARY, SECONDARY, SECONDARY],
          wear=[0, 0.5, 1, 1, 0.5, 0.5, 1, 1, 1], cap=(False, True))  # fmt: skip
    lathe(geo, [(5.5, 0.5), (6.2, 0.7), (7.0, 0.45), (7.4, 0)], m, 10, STRIP, emit=[0.4, 1, 1, 1], cap=(False, False))
    for k in range(3):
        t = 2 * math.pi * k / 3 + 0.4
        pipe(geo, [(m @ np.array([math.cos(t) * 7.6, math.sin(t) * 7.6, -0.4, 1]))[:3], (m @ np.array([0, 0, 4.8, 1]))[:3]], 0.14, 5, BARE)


def watcher():
    model = Model("alien_watcher")
    hull = model.part("hull")
    rng = np.random.default_rng(29)
    body = Sweep([((0, 0.2, 8.4), 1.7, 1.6), ((0, 0.5, 6.4), 3.0, 2.8), ((0, 0.6, 3.0), 3.7, 3.5), ((0, 0.5, -1.5), 3.4, 3.2), ((0, 0.3, -6.0), 2.2, 2.2), ((0, 0.2, -10), 1.2, 1.3), ((0, 0.2, -12.4), 0.9, 0.9)], keel=1.0)
    core(hull, body, 16, 10, 0.93, code=MACHINERY)
    armour(hull, body, [0.04, 0.18, 0.33, 0.48, 0.63, 0.78, 0.93], 10, rng, thick=0.14, rise=0.26, frost=0.5, skip=lambda b: 0.64 < b % 1 < 0.86)
    for i, a in enumerate((0.10, 0.26, 0.42, 0.58, 0.74)):  # belly
        outline = [(a, 0.65), (a, 0.85), (a + 0.14, 0.84), (a + 0.18, 0.78), (a + 0.18, 0.72), (a + 0.14, 0.66)]
        plate(hull, body, outline, [(0, -0.2, 0), (0, 0.12, 0.6), (0.08, 0.2, 1)], SECONDARY if i % 2 else PRIMARY, db=1 / 24, tone=0.5)
    # Lantern: a hood over the chin that carries the lens, on two arms
    for s in (1, -1):
        rib(hull, [(s * 2.8, 1.6, 4.2), (s * 4.0, 1.0, 6.6), (s * 3.9, -0.4, 8.8), (s * 3.0, -1.0, 10.0)], 0.55, 0.75, rng, breaks=4, count=8, up=UP, code=SHELL, glow=True)
        seam_light(hull, body, [(a, 0.03 if s > 0 else 0.47) for a in np.linspace(0.14, 0.86, 10)], 0.26, 0.7, lift=0.34)
        pores(hull, body, [(a, (b if s > 0 else 0.5 - b)) for a in np.linspace(0.15, 0.8, 9) for b in (0.09, -0.06)], rng, 0.14, lift=0.34, lit=0.6)
        # Fins of ice, like those of a skate
        fin(hull, (s * 3.2, 0.2, 1.0), (s * 7.4, 1.2, -5.6), 4.2, 0.5, rng, metal=0.36)
        fin(hull, (s * 2.4, -1.2, -3.0), (s * 4.8, -3.2, -8.0), 2.6, 0.36, rng, metal=0.36)
        fin(hull, (s * 0.9, 0.3, -9.6), (s * 3.4, 0.9, -14.6), 2.2, 0.3, rng, metal=0.3)
    fin(hull, (0, 3.4, 2.6), (0, 7.0, -4.4), 4.4, 0.5, rng)
    fin(hull, (0, 2.0, -5.6), (0, 4.0, -10.4), 2.6, 0.36, rng)
    fin(hull, (0, 0.8, -10.6), (0, 3.4, -15.2), 2.2, 0.3, rng)
    fin(hull, (0, -0.4, -10.6), (0, -2.8, -14.8), 2.2, 0.3, rng)
    # Feelers: a pair of aerials that lean forward over the light
    for s in (1, -1):
        pipe(hull, [(s * 0.9, 3.4, 4.6), (s * 1.5, 5.4, 7.2), (s * 1.3, 5.6, 10.6), (s * 0.7, 4.4, 12.6)], 0.10, 5, HORN, smooth=2)
        spear(hull, (s * 0.72, 4.5, 12.4), (s * 0.5, 3.7, 13.6), 0.17, rng, sides=5)
    maw(hull, (0, 0.2, -12.2), (0, 0, -1), 0.95, petals=5, sides=12, rng=rng, plain=True)
    m = look((0, -1, 9.0), (0, -0.06, 1))
    lens = model.part("lens")
    lathe(lens, [(-3.0, 1.4), (-2.4, 2.4), (-0.8, 3.0), (1.4, 3.2), (1.9, 3.05), (1.9, 2.7), (1.0, 2.6), (0.6, 2.5)], m, 28, codes=[SECONDARY, SHELL, SECONDARY, BARE, SHELL, RUBBER, RUBBER],
          wear=[0, 0.4, 0.4, 1, 1, 1, 0, 0], cap=(True, False), tone=0.5)  # fmt: skip
    lathe(lens, [(0.4, 2.55), (0.72, 2.3), (0.95, 1.2), (1.0, 0)], m, 24, codes=[ENGINE] * 3, emit=[0.3, 0.5, 0.95, 1], cap=(False, False))
    for r in (2.2, 1.55, 0.9):  # Fresnel rings
        lathe(lens, [(0.7, r + 0.07), (1.25, r + 0.05), (1.25, r - 0.05), (0.8, r - 0.07)], m, 24, LENS, cap=(False, False))
    for k in range(10):
        t = 2 * math.pi * k / 10
        out = m[:3, :3] @ vec(math.cos(t), math.sin(t), 0)
        p = m[:3, 3] + out * 3.1 + m[:3, 2] * 0.9
        lathe(lens, [(-0.2, 0.26), (0.24, 0.24), (0.3, 0.12)], look(p, out, m[:3, 2]), 6, BARE, wear=[0, 1, 1], cap=(False, True))
        if k in (1, 2, 3, 4):
            sail(lens, p + m[:3, 2] * 0.4, p + out * 0.9 + m[:3, 2] * 2.6, 1.4, 0.24, rng, levels=2, sweep=np.cross(out, m[:3, 2]))
    for k in range(6):
        t = math.radians(205 + 26 * k)
        icicle(lens, m[:3, 3] + m[:3, :3] @ vec(math.cos(t) * 3.1, math.sin(t) * 3.1, 1.2), (0, -1, 0.05), float(rng.uniform(0.6, 1.6)), 0.15, rng)
    block(hull, move(1.4, 3.2, -1.4) @ rotate("y", 30), (0.8, 0.5, 1.0), rng, 5, 8, 0.03, low=vec(0, -1, 0))
    model.pivot("lens", (0, -1, 9))
    model.point("muzzle_beam", (0, -1.06, 10.4), (0, -0.06, 1), 2.6)
    model.point("exhaust_tail", (0, 0.2, -12.6), (0, 0, -1), 0.7)
    model.point("smoke_hull", (0, 3.4, 0), UP)
    model.point("smoke_lens", (0, 1.6, 9.4), (0, 0.6, 1))
    model.finish(ao_distance=1.8, spill=0.8)


MODELS = {"alien_jammer": jammer, "alien_watcher": watcher}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
