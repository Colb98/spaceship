"""Portraits of the ten bosses on a clear background, 1200 x 900. See `pictures.py`.

The screens draw them in colour once a chapter is beaten and as a black shape with a rim of light
before: the outline has to be clean, so nothing here glows beyond its own surface.
"""

import math

from growthkit import mycelion
from picturekit import PICTURES, Picture, aim, pose, serpent, turned, unit

EMBERS = (1.0, 0.56, 0.14)


def portrait(number, fov=28.0):
    """Registers a boss. The scene builds it anywhere; `Picture.fit` puts it into the frame."""

    def register(scene):
        def paint(quality, path):
            pic = Picture(number, fov=fov, size=(1200, 900), quality=quality, alpha=True, seed=number)
            more = scene(pic) or {}
            pic.fit()
            pic.finish(path, **{"limit": 110_000, "samples": 200, "grain": 0, "vignette": 0, "bloom": 0, "contrast": 1.08, "exposure": 1.0, **more})

        PICTURES[f"boss-{number}"] = paint
        return scene

    return register


def studio(pic, key=(1.0, 0.94, 0.86), rim=(0.6, 0.8, 1.0), other=(1.0, 0.7, 0.45), strength=2.6, fill=0.05, sky=0.8):
    """Light for a portrait: a warm key from the upper left, two rims from behind, a little sky."""
    pic.sun(unit((-0.60, 0.65, -0.62)), key, strength, 3)
    pic.sun(unit((0.80, 0.45, 0.52)), rim, strength * 1.5, 3)
    pic.sun(unit((-0.75, 0.15, 0.70)), other, strength * 0.9, 3)
    pic.surround(sky, flat=(fill, fill, fill * 1.15), lamps=[((0.9, 0.2, -0.4), tuple(c * 0.55 for c in rim), 28), ((-0.4, -0.9, -0.2), tuple(c * 0.25 for c in other), 45), ((-0.3, 0.8, -0.8), tuple(c * 0.7 for c in key), 25)])


@portrait(1)
def broodmother(pic):
    studio(pic, (1.0, 0.90, 0.85), (0.62, 0.72, 1.0), (1.0, 0.45, 0.75), 3.4)
    ship = pic.model("boss_broodmother", (0, 0, 900), (218, -15, 5), strips=1.5, flames=0, hide=("door",))
    for i in range(1, 5):
        out, way, _ = ship.point(f"bay_exit_{i}")
        pic.lamp(out + way * 12, (1.0, 0.2, 0.75), 1.4, 26)


@portrait(2)
def leviathan(pic):
    studio(pic, (0.92, 0.97, 1.0), (0.55, 0.78, 1.0), (0.75, 0.85, 1.0), 2.6)
    path = [(-66, -34, 420), (-6, -52, 470), (74, -30, 520), (116, 36, 560), (76, 102, 590), (-8, 112, 610), (-96, 84, 640), (-150, 30, 680), (-128, -30, 730), (-60, -20, 780), (30, 6, 800)]
    gape = {"jaw_r": pose(0.5, 0.28), "jaw_l": pose(-0.5, 0.28), "jaw_upper": pose(0, -0.24)}
    links = serpent(path, 13)
    place, _ = links[0]
    head = pic.model("boss_leviathan", place, turn=aim(place, place + (-46, 6, -70), 8), strips=1.6, poses=gape, part_strips={"core": 1.0}, flames=0)
    pic.lamp(head.world((0, 0, 34)), (0.55, 0.75, 1.0), 2.0, 14)
    for i, (p, m) in enumerate(links[1:]):
        lit = i % 2 == 1
        pic.model("boss_leviathan_tail" if i == 12 else "boss_leviathan_body", p, turn=m, strips=1.8, hide=() if lit else ("joint", "iris"), poses={"iris": pose(roll=0.26)} if lit else None, flames=0)


@portrait(3)
def forge_titan(pic):
    studio(pic, (1.0, 0.86, 0.72), (1.0, 0.55, 0.28), (1.0, 0.36, 0.12), 3.2)
    lift = pose(0.12, -0.95, 0.0)
    titan = pic.model("boss_forge_titan", (0, 0, 1000), (212, -2, 0), strips=1.5, part_strips={"plate_1": 2.6, "furnace": 1.8}, flames=0,
                      poses={"arm_r": lift, "hammer": lift, "head": pose(0.2, 0.05), "shutter_r": pose(1.75), "shutter_l": pose(-1.75), "ladle": pose(0, 0.3)})  # fmt: skip
    pic.lamp(titan.point("light_furnace")[0] + (0, 0, -30), (1.0, 0.45, 0.12), 3.0, 50)
    pic.lamp(titan.point("light_ladle")[0] + (0, 14, -10), (1.0, 0.45, 0.12), 2.0, 26)


@portrait(4)
def organism(pic):
    studio(pic, (0.95, 1.0, 0.72), (0.65, 1.0, 0.55), (1.0, 0.45, 0.55), 2.6, sky=0.9)
    nodes, spot = mycelion(pic, (0, 0, 1500), turned(207, 8, 6), 1.0, glow=1.0)
    pic.streaks.clear()
    for p in nodes:
        pic.lamp(p + unit(-p) * 36, (1.0, 0.45, 0.10), 1.6, 40)
    pic.lamp(spot((0, 20, 90)), (1.0, 0.36, 0.09), 1.6, 80, 20)


@portrait(5)
def warden(pic):
    studio(pic, (0.95, 0.94, 1.0), (0.60, 0.50, 1.0), (1.0, 0.62, 0.95), 2.6)
    gem = pic.model("boss_prism_warden", (0, 0, 900), (200, -7, 4), strips=1.6, engines=1.25, part_strips={"core": 2.0}, poses={"door_*": pose(0.85)}, flames=0)
    pic.lamp(gem.point("light_core")[0] + (0, 0, -42), (1.0, 0.62, 0.2), 4.0, 50)


@portrait(6)
def revenant(pic):
    studio(pic, (1.0, 0.95, 0.88), (0.62, 0.80, 1.0), (0.62, 0.40, 1.0), 2.4)
    him = pic.model("boss_revenant", (0, 0, 90), (217, -15, 13), strips=1.7, engines=1.2, part_strips={"wing_l": 2.4, "wing_r": 2.4}, part_damage={"canopy": 0.42}, hide=("patch_*",), embers=0.4, flames=0)
    pic.lamp(him.point("light_soul")[0] + (0, 1.0, -2.5), (0.5, 0.25, 1.0), 1.6, 3)


@portrait(7)
def twins(pic):
    studio(pic, (1.0, 0.94, 0.88), (0.60, 0.58, 1.0), (1.0, 0.66, 0.30), 2.8)
    surge = pic.model("boss_tempest_surge", (10, 47, 560), (146, -10, -10), strips=1.7, flames=0, part_strips={"horn": 2.4, "coil": 2.4})
    gale = pic.model("boss_tempest_gale", (0, -36, 470), (221, -9, 10), strips=1.6, flames=0, part_strips={"horn": 2.4, "coil": 2.4})
    for twin, colour in ((gale, (1.0, 0.68, 0.24)), (surge, (0.5, 0.4, 1.0))):
        for name in ("light_horn", "light_coil"):
            pic.lamp(twin.point(name)[0] + (0, 8, -12), colour, 1.8, 18)


@portrait(8)
def riftweaver(pic):
    studio(pic, (0.92, 0.95, 1.0), (0.50, 0.42, 1.0), (0.25, 0.95, 0.85), 3.2, 0.07)
    her = pic.model("boss_riftweaver", (0, 0, 600), (207, -9, 6), strips=1.6, part_strips={"loom": 2.0}, hide=("web_*",), flames=0)
    for name in ("muzzle_eye_l", "muzzle_eye_r"):
        pic.lamp(her.point(name)[0] + (0, 2, -12), (0.08, 0.86, 0.78), 1.0, 12)
    pic.lamp(her.point("light_loom")[0], (0.6, 0.4, 1.0), 2.5, 40)


@portrait(9, fov=62)
def bastion(pic):
    studio(pic, (1.0, 0.90, 0.76), (1.0, 0.72, 0.42), (0.75, 0.80, 1.0), 3.6)
    turn = turned(-9, 4, 0)
    cages = {f"cage_{n}_{side}": pose(0, 2.09 if side == "b" else -2.09) for n in (1, 2, 3) for side in "ab"}
    yaw = math.pi - 0.35
    fort = pic.model("boss_bastion", (0, 0, 1500), turn=turn, strips=1.7, engines=1.6, flames=0,
                     poses={**cages, "cannon_mount": pose(yaw), "cannon": pose(yaw, -0.22), "cannon_iris": pose(yaw, -0.22, 0.52)})  # fmt: skip
    for n in (1, 2, 3):
        pic.lamp(fort.point(f"light_reactor_{n}")[0] + turn[:, 1] * 24, EMBERS, 5.0, 44)
    for x in (-92, 92):
        for z in (-380, -120, 0, 130, 260, 390):
            pic.model("alien_turret", fort.world((x, 100, z)), turn=turn, scale=1.6, strips=1.8, flames=0, poses={"house": pose(math.pi - 0.3), "barrels": pose(math.pi - 0.3, -0.35)})


@portrait(10)
def eclipse(pic):
    studio(pic, (1.0, 0.92, 0.80), (1.0, 0.76, 0.46), (0.80, 0.82, 1.0), 3.4, 0.07)
    her = pic.model("boss_eclipse", (0, 0, 1700), (150, -13, -8), strips=1.6, part_strips={"corona": 3.0, "generator_*": 2.4, "channel_*": 0.0}, hide=("channel_*",), engines=0.8, flames=0)
    pic.lamp(her.point("light_core")[0], (1.0, 0.80, 0.5), 2.0, 90)


