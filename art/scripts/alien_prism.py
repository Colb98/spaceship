"""Builds the two large machines of Prism Expanse, one file each.

    /Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/alien_prism.py [-- name ...]

`alien_hauler`, a beast of burden with three rose crystals on its back, and `alien_burning_glass`,
a lens on an axis that burns down whatever it looks at. Zones sit where Hauler.ts and
BurningGlass.ts in src/gameplay/enemies have their volumes.
"""

import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alienkit import Blade, Sweep, Vessel, blade, core, eye, maw, pores, rib, scales, seam_light, shells, spike  # noqa: E402
from prismkit import CLEAR, OBSIDIAN, Solid, _put, bar, bipyramid, druse, gem, grown, shard  # noqa: E402
from shipkit import (  # noqa: E402
    HORN, MACHINERY, PRIMARY, SECONDARY, SHELL, SINEW, STRIP, Geo, Model, lathe, look, pipe, plate, unit, vec,
)  # fmt: skip

# --- hauler -----------------------------------------------------------------------------------

BODY = Vessel(
    [(55, 2.6, 2.4, -3.0), (51, 6.6, 5.4, -2.4), (44, 9.6, 8.2, -1.8), (32, 10.8, 8.8, -2.6), (10, 11.4, 8.6, -3.2), (-12, 11.2, 8.6, -3.2), (-30, 9.4, 7.8, -2.6), (-42, 6.4, 6.0, -1.8), (-48, 3.2, 3.4, -1.2)],
    square=2.7,
)  # fmt: skip
PODS = (24.0, 1.0, -22.0)


def hauler():
    model = Model("alien_hauler")
    hull = model.part("hull")
    rng = np.random.default_rng(100)

    def shade():
        return float(np.clip(rng.normal(0.5, 0.2), 0, 1))

    core(hull, BODY, 20, 14, 0.93, MACHINERY, 54, -47)
    # Flanks: rows of broad scales, laid from the head to the tail
    rows = [49.5, 40, 29, 18, 7, -4, -15, -26, -37]
    scales(hull, BODY, rows, 6, rng, 0.75, 1.0, 0.93, 1.20, point=0.42, bevel=0.3)
    scales(hull, BODY, rows, 6, rng, 0.75, 1.0, 0.30, 0.57, point=0.42, bevel=0.3)
    # Belly: seven sledge plates, flat and heavy, each over the next
    for i, z in enumerate(np.linspace(47, -30, 8)):
        z1 = z - 14.5
        w = 0.155 if i not in (0, 7) else 0.12
        outline = [(z, 0.75 - w * 0.8), (z, 0.75 + w * 0.8), (z - 3, 0.75 + w), (z1 + 4, 0.75 + w), (z1, 0.75 + w * 0.45), (z1, 0.75 - w * 0.45), (z1 + 4, 0.75 - w), (z - 3, 0.75 - w)]
        plate(hull, BODY, outline, [(0, -1.2, 0), (0, 0.9, 0.6), (0.4, 1.4, 1), (1.4, 1.4, 0.2), (1.7, 1.15, 0.6)], SHELL, codes=[SHELL, SHELL, SECONDARY, SECONDARY], fill_code=PRIMARY if i % 2 else SECONDARY, db=1 / 32, da=5, tone=shade(),
              lift=lambda a, _b, z=z, z1=z1: 1.1 * np.clip((z - a) / (z - z1), 0, 1))  # fmt: skip
    # Ridge between the crystals, along the spine
    for z0, z1 in ((50, 38), (15.5, 9.5), (-7.5, -13.5), (-34, -46)):
        long = z0 - z1
        outline = [(z0, 0.25), (z0 - long * 0.3, 0.25 + 0.055), (z1 + long * 0.2, 0.25 + 0.05), (z1, 0.25), (z1 + long * 0.2, 0.25 - 0.05), (z0 - long * 0.3, 0.25 - 0.055)]
        plate(hull, BODY, outline, [(0, -0.8, 0), (0, 1.0, 0.6), (0.4, 1.5, 1)], SHELL, fill_code=SHELL, db=1 / 40, tone=shade())
    # Skull and tail: rings of shell that close the body at both ends
    skull = Sweep([((0, -1.6, 41.0), 10.6, 9.4), ((0, -1.7, 45.5), 10.2, 8.8), ((0, -2.2, 50.0), 8.0, 6.8), ((0, -2.7, 53.6), 5.4, 4.6), ((0, -3.0, 55.6), 3.2, 2.8)], keel=1.0)
    shells(hull, skull, [0.0, 0.34, 0.64, 1.0], count=16, flare=0.05, rng=rng, light=True)
    rump = Sweep([((0, -2.4, -33), 9.4, 8.4), ((0, -2.0, -40), 7.4, 6.8), ((0, -1.5, -46), 5.0, 4.6), ((0, -1.0, -51), 2.6, 2.4), ((0, -0.6, -55), 0.4, 0.4)], keel=1.0)
    shells(hull, rump, [0.0, 0.28, 0.55, 1.0], count=16, flare=0.07, rng=rng, light=True, glow=True)
    # Crest between the horns
    rib(hull, [(0, 5.4, 43), (0, 7.4, 48), (0, 7.0, 53), (0, 4.1, 57)], 1.5, 1.4, rng, breaks=4, count=8, up=(1, 0, 0), flare=0.14)
    for s in (1, -1):
        side = lambda b, s=s: b if s > 0 else 0.5 - b  # noqa: E731
        # A line of light under the scales, from the head to the engines
        seam_light(hull, BODY, [(z, side(-0.082 + 0.006 * math.sin(z * 0.4))) for z in np.linspace(44, -34, 22)], 0.7, 0.5, lift=1.3)
        pores(hull, BODY, [(z, side(b)) for z in np.arange(40, -30, -5.5) for b in (0.02, 0.075)], rng, 0.42, lift=1.75, lit=0.35)
        # Horns of an ox, low and forward
        rib(hull, [(s * 6.5, 1.0, 47), (s * 12.5, 1.6, 50), (s * 14.0, 0.4, 56), (s * 10.2, -1.0, 61.5)], 2.0, 1.7, rng, breaks=5, count=9, up=(0, 1, 0), flare=0.12)
        for x, y, z, r in ((3.9, 0.6, 53.0, 1.05), (6.6, 1.2, 50.2, 0.8), (6.2, -2.6, 51.4, 0.7)):
            eye(hull, (s * x, y, z), (s * x * 0.10, 0.05, 1), r, sides=12, emit=0.9)
        # Tusks under the mouth
        rib(hull, [(s * 3.0, -5.4, 49), (s * 4.2, -8.6, 52), (s * 3.2, -9.4, 57)], 0.9, 0.8, rng, breaks=3, count=7, up=(0, 1, 0))
        # Short legs folded along the keel: it lands on them
        for z, k in ((30, 1.0), (4, 1.1), (-20, 0.95)):
            rib(hull, [(s * 9.6, -6.5, z), (s * 14.2 * k, -9.0, z - 2), (s * 13.6 * k, -13.8, z - 6), (s * 9.4, -15.2, z - 10)], 1.5, 1.2, rng, breaks=3, count=7, up=(0, 0, 1), flare=0.14)
        # Arms that carry the engines
        for z, y in ((-28, 1.5), (-38, -2.5)):
            bar(hull, [(s * 6, y, z + 2), (s * 11.5, y * 0.6 - 0.5, z - 0.5)], [(1.8, 2.2), (1.3, 1.6)], rng, OBSIDIAN.but(edge=0.16), 6)
        pipe(hull, [(s * 6, 4.6, -22), (s * 9.5, 5.2, -28), (s * 13, 4.6, -31), (s * 14, 3.2, -33)], 0.6, 7, SINEW, smooth=2)
    # Mouth: a slit of light in a lip of shell
    lathe(hull, [(-1.5, 4.0), (0.6, 4.2), (1.3, 3.4), (0.9, 2.6)], look((0, -4.6, 54.4), (0, -0.35, 1)), 16, codes=[SHELL, SHELL, SINEW], cap=(False, False), squash=(1.2, 0.55))
    lathe(hull, [(0.0, 2.8), (0.6, 2.2), (0.3, 0)], look((0, -4.6, 54.4), (0, -0.35, 1)), 12, STRIP, emit=[0.05, 0.12, 0.45], cap=(False, False), squash=(1.2, 0.5))
    for k in range(9):  # teeth
        a = 2 * math.pi * (k + 0.5) / 9
        root = (look((0, -4.6, 54.4), (0, -0.35, 1)) @ np.array([math.cos(a) * 3.3, math.sin(a) * 1.55, 0.7, 1]))[:3]
        tip = (look((0, -4.6, 54.4), (0, -0.35, 1)) @ np.array([math.cos(a) * 1.3, math.sin(a) * 0.35, 1.9, 1]))[:3]
        spike(hull, root, tip, 0.42, code=HORN, sides=5)
    # Flak turret under the belly
    m = look((0, -12.6, -8), (0, -1, 0), (0, 0, 1))
    lathe(hull, [(-1, 4.6), (0.6, 4.4), (1.0, 3.6), (2.6, 3.0), (3.6, 1.6), (3.8, 0)], m, 16, codes=[SECONDARY, SHELL, SHELL, HORN, HORN], wear=[0, 1, 0, 0, 0, 0], cap=(False, False))
    for x in (-1.0, 1.0):
        lathe(hull, [(0, 0.62), (4.6, 0.5), (4.8, 0.75), (5.8, 0.7), (5.8, 0.4), (4.9, 0.3), (4.9, 0)], look((x, -14.6, -6), (0, -0.25, 1)), 9, codes=[HORN, HORN, SHELL, SHELL, SINEW, STRIP], emit=[0, 0, 0, 0, 0, 0.5, 0.9], cap=(False, False))

    rose = CLEAR.but(edge=0.20, low=0.0, high=0.78, gamma=2.9, second=0.2, rim=0.9, veils=2, black=0.06, least=0.004)
    for i, z in enumerate(PODS):
        # Cradle: what is left when the crystal has burst has to look finished
        seat = look((0, 4.4, z), (0, 1, 0), (0, 0, 1))
        lathe(hull, [(-2.0, 9.4), (0.2, 9.0), (1.4, 8.0), (1.7, 7.0), (0.9, 6.2), (-0.8, 4.0), (-1.2, 0)], seat, 20, codes=[SHELL, SHELL, HORN, SINEW, SINEW, MACHINERY], cap=(False, False), tone=0.5, squash=(1, 1.05))
        for k in range(4):
            a = 1.57 * k + 0.6 + i
            druse(hull, (math.cos(a) * 4.0, 3.6, z + math.sin(a) * 4.0), (math.cos(a) * 0.3, 1, math.sin(a) * 0.3), 2.6, 0.8, rng, 3, rose.but(edge=0.07, high=0.35, rim=0.3, plain=1.0, veils=0), big=1)
        for s in (1, -1):
            for j, dz in enumerate((-7.0, 0.4, 7.6)):
                top = 20.8 if j == 1 else 18.4
                claw = rib(hull, [(s * 8.6, 0.5, z + dz * 1.0), (s * 12.4, 5.8, z + dz * 1.12), (s * 12.0, 13.0, z + dz * 1.0), (s * 7.6, top - 0.6, z + dz * 0.8), (s * 3.4, top + 0.8, z + dz * 0.55)], 1.25, 1.0, rng, breaks=4, count=6,
                           up=(0, 0, 1), flare=0.14, code=SHELL)  # fmt: skip
                if j == 1:
                    seam_light(hull, claw, [(a, 0.0 if s < 0 else 0.5) for a in np.linspace(0.2, 0.86, 9)], 0.28, 0.7, lift=0.12)
        # The crystal: cut for the way, long side along the back, under tension
        pod = model.part(f"pod_{i + 1}")
        middle = vec(0, 11.6, z)
        stone = bipyramid(middle, (0.03 * (i - 1), 0.05, 1), 13.4, 9.6, rng, 8, girdle=0.42, jitter=0.07, cap=0.26, turn=22.5)
        for turn in (0, 1, 2, 3):  # broad facets over the shoulders, one jeweller's cut each
            a = math.radians(45 + 90 * turn)
            n = unit(vec(math.cos(a), math.sin(a), 0.75 * (1 if turn % 2 else -1)))
            stone.cut(middle + n * 9.2, n)
        gem(pod, stone, rng, rose.but(inner=(middle, 3.6, 0.7)))
        model.pivot(f"pod_{i + 1}", middle)
        model.point(f"smoke_pod_{i + 1}", (0, 8, z), (0, 1, 0))

    for s, name in ((1, "engine_r"), (-1, "engine_l")):
        geo = model.part(name)
        x = s * 14
        body = Sweep([((x, -1, -25.0), 1.6, 1.6), ((x, -1, -28), 4.0, 4.0), ((x, -1, -33), 5.6, 5.6), ((x, -1, -39), 5.7, 5.7), ((x, -1, -45), 4.6, 4.6)], keel=1.0)
        core(geo, body, 14, 8, 0.86, MACHINERY)
        shells(geo, body, [0.0, 0.20, 0.42, 0.66, 1.0], count=14, flare=0.09, rng=rng, glow=True, end=False)
        maw(geo, (x, -1, -46.0), (0, 0, -1), 4.0, petals=6, sides=16, rng=rng, claws=HORN, reach=0.8, light=True)
        for k in range(3):
            a = math.radians((-20, 40, 100)[k] if s > 0 else (200, 140, 80)[k])
            d = vec(math.cos(a), math.sin(a), 0)
            fin = Blade([(vec(x, -1, -32) + d * 5.0, vec(x, -1, -41) + d * 5.0, 1.0), (vec(x, -1, -38) + d * 7.6, vec(x, -1, -44) + d * 7.0, 0.5), (vec(x, -1, -46) + d * 8.4, vec(x, -1, -47) + d * 8.2, 0.08)], up=np.cross(d, (0, 0, 1)))
            blade(geo, fin, 9, 5, SHELL, shade())
        model.point(f"exhaust_{name[-1]}", (x, -1, -46.4), (0, 0, -1), 3.0)
        model.point(f"smoke_{name}", (x, 4, -36), (0, 1, 0))
    model.point("muzzle_flak", (0, -16, 0), (0, -0.25, 1))
    model.point("smoke_hull", (0, 6, 40), (0, 1, 0))
    for part, content in model.parts.items():
        print(f"    {part:<12}{content.triangles():>7}")
    model.finish(ao_distance=6, ao_samples=64, spill=0.35)


# --- burning glass ----------------------------------------------------------------------------


def burning_glass():
    """Lens of 62 m in a ring of black glass on an axis of crystal. Behind it a cage that gathers,
    in front tines that focus: from every side one sees where it points."""
    model = Model("alien_burning_glass")
    hull = model.part("hull")
    rng = np.random.default_rng(76)
    glass = OBSIDIAN.but(edge=0.34, high=0.14, black=0.09, rim=0.8, veils=0)
    clear = CLEAR.but(edge=0.34, low=0.0, high=0.8, gamma=2.5, second=0.2, rim=0.8, veils=2, black=0.05, least=0.0055)

    def ring(r, z, sides, shift=0.0):
        return [vec(math.cos(2 * math.pi * (k + shift) / sides) * r, math.sin(2 * math.pi * (k + shift) / sides) * r, z) for k in range(sides)]

    # The lens: round, thick in the middle, cut in steps on both sides
    points = []
    for r, z, shift in ((31.0, 1.2, 0.0), (24.5, 7.2, 0.5), (16.6, 10.9, 0.0), (8.5, 12.8, 0.5)):
        points += [*ring(r, z, 12, shift), *ring(r, -z, 12, shift)]
    gem(hull, Solid(points, 1.0), rng, clear.but(inner=(vec(0, 0, 0), 8.0, 0.4), veils=1))
    # Pupil: the light that gathers for a shot. It brightens with the strips of this part.
    focus = model.part("focus")
    for s in (1, -1):
        isle = Geo.new_isle()
        for k in range(12):
            a0, a1 = 2 * math.pi * (k + 0.5) / 12, 2 * math.pi * (k + 1.5) / 12
            middle = (a0 + a1) / 2
            p = [vec(math.cos(a0) * 8.2, math.sin(a0) * 8.2, s * 13.0), vec(math.cos(a1) * 8.2, math.sin(a1) * 8.2, s * 13.0)]
            inner = [vec(math.cos(a0) * 7.2, math.sin(a0) * 7.2, s * 13.2), vec(math.cos(a1) * 7.2, math.sin(a1) * 7.2, s * 13.2)]
            _put(focus, [*p, inner[1], inner[0]], (0.25, 0.25, 0.6, 0.6), STRIP, isle, vec(0, 0, s))
            reach = 2.2 if k % 3 else 0.6
            d = vec(math.cos(middle), math.sin(middle), 0)
            side = vec(-d[1], d[0], 0)
            _put(focus, [d * 6.6 + side * 0.9 + (0, 0, s * 13.2), d * 6.6 - side * 0.9 + (0, 0, s * 13.2), d * reach + (0, 0, s * 13.6)], (0.12, 0.12, 0.9), STRIP, isle, vec(0, 0, s))
            # Rays towards the rim, in the grooves between two facets
            _put(focus, [d * 17.0 * 0.966 + side * 0.32 + (0, 0, s * 10.95), d * 17.0 * 0.966 - side * 0.32 + (0, 0, s * 10.95), d * 9.2 + (0, 0, s * 13.0)], (0.05, 0.05, 0.35), STRIP, isle, vec(0, 0, s))
    model.pivot("focus", (0, 0, 0))
    # Ring: twelve hewn members, thicker at the axis
    steps = 10
    for k in range(steps):
        a0, a1 = 2 * math.pi * (k + 0.5) / steps, 2 * math.pi * (k + 1.5) / steps
        w = [2.0 + 1.8 * abs(math.sin(a)) ** 4 for a in (a0, a1)]
        bar(hull, [vec(math.cos(a0) * 34.2, math.sin(a0) * 34.2, 0), vec(math.cos(a1) * 34.2, math.sin(a1) * 34.2, 0)], [(3.6, w[0]), (3.6, w[1])], rng, glass, 6, (math.cos((a0 + a1) / 2), math.sin((a0 + a1) / 2), 0))
        d = vec(math.cos(a0), math.sin(a0), 0)
        if abs(d[1]) < 0.9:
            grown(hull, d * 34.5, d * 40.5 + (0, 0, -3.5), 1.6, rng, clear.but(edge=0.14, plain=1.0, veils=0), 5, point=0.6)
        for s in (1, -1):  # clamps on the edge of the lens
            grown(hull, d * 34 + (0, 0, s * 2.8), d * 27.2 + (0, 0, s * 6.6), 1.3, rng, glass.but(edge=0.12, plain=1.0, veils=0), 4, point=0.6)
    # Tines in front, gathering towards the focus; a cage behind
    for k in range(6):
        a = 2 * math.pi * k / 6
        d = vec(math.cos(a), math.sin(a), 0)
        t = vec(-d[1], d[0], 0)
        bar(hull, [d * 34.5 + (0, 0, 2), d * 31.0 + t * 3.0 + (0, 0, 17), d * 20.0 + t * 7.0 + (0, 0, 30)], [(1.7, 2.6), (1.2, 2.0), (0.7, 1.1)], rng, glass, 5, tuple(d))
        grown(hull, d * 20.6 + t * 6.8 + (0, 0, 29), d * 13.0 + t * 8.6 + (0, 0, 38), 1.7, rng, clear.but(edge=0.16, depth=1, second=0.4), 5, point=0.5)
        if k % 3:
            bar(hull, [d * 34.5 - (0, 0, 2), d * 27.0 - t * 2.0 - (0, 0, 20), d * 10.0 - t * 4.0 - (0, 0, 34)], [(1.5, 2.2), (1.1, 1.8), (0.8, 1.2)], rng, glass, 5, tuple(d))
    boss = bipyramid((0, 0, -35.0), (0, 0, 1), 7.5, 10.5, rng, 8, girdle=0.25, jitter=0.06)
    gem(hull, boss, rng, glass.but(high=0.4, rim=0.9))
    # Axis: a needle of crystal above and one below
    for s in (1, -1):
        up = vec(0, s, 0)
        reach = 82 if s > 0 else 81
        rise = lambda p: 0.4 + 0.8 * np.clip((np.abs(p[:, 1]) - 38) / 44, 0, 1)  # noqa: E731
        gem(hull, shard(up * 38, up * reach, 7.2, rng, 6, taper=0.62, point=0.42, foot=1.0, twist=14), rng, clear.but(edge=0.4, least=0.008), fade=rise)
        for k, (top, r) in enumerate(((68, 6.0), (62, 6.8), (57, 7.6), (52, 8.2))):
            a = 1.62 * k + (0.4 if s > 0 else 1.3)
            d = vec(math.cos(a), 0, math.sin(a))
            gem(hull, shard(up * 36 + d * r * 1.15, up * top + d * r * 0.55, 4.3, rng, 6, taper=0.8, point=0.3, foot=1.0), rng, clear.but(edge=0.28, depth=1, veils=1, least=0.02), fade=rise)
        for k in range(5):  # collar between needle and ring
            a = 2 * math.pi * k / 5
            d, t = vec(math.cos(a), 0, math.sin(a)), vec(-math.sin(a), 0, math.cos(a))
            block = [d * r + t * w + up * y for r, y in ((4, 33), (4, 41), (10.5, 34), (12.2, 37.5), (9.6, 42.5)) for w in (-6.2, 6.2)]
            gem(hull, Solid(block, 1.0), rng, glass)
            grown(hull, d * 9.5 + up * 40, d * 15.5 + t * 3 + up * 49, 1.9, rng, clear.but(edge=0.16, plain=1.0, veils=1), 5, point=0.6)
    model.point("muzzle_lens", (0, 0, 60), (0, 0, 1), 12)
    model.point("light_focus", (0, 0, 16), (0, 0, 1), 120)
    model.point("smoke_hull", (0, 40, 0), (0, 1, 0))
    for part, content in model.parts.items():
        print(f"    {part:<12}{content.triangles():>7}")
    model.finish(ao_distance=6, ao_samples=48)


MODELS = {"alien_hauler": hauler, "alien_burning_glass": burning_glass}
wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(MODELS)
for name in wanted:
    MODELS[name]()
