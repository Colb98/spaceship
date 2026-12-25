"""Pictures of the missions of chapters 1 to 5. See `pictures.py` for how to render them.

The left 45 percent stand behind the text of the briefing and the right 20 percent behind a panel:
subjects sit at 55 to 75 percent of the width, and the left third is calm and dark.
"""

import math

import numpy as np
import skykit as sk
from growthkit import AMBER, GREEN, ball, blister, grazer, gullet, heart_material, mycelion, spore_nest, valve
from picturekit import (
    DANGER,
    PLASMA,
    PULSE,
    aim,
    ball_points,
    crystal_material,
    curve,
    fog,
    glow_material,
    ice_material,
    picture,
    pose,
    rock_material,
    serpent,
    surface_spots,
    turned,
    unit,
)

# --- chapter 1, Helios Reach: warm sun, blue world with rings --------------------------------

HELIOS = (1.0, 0.83, 0.6)
EARTH = dict(rings=dict(inner=1.42, outer=2.25, color=(0.36, 0.29, 0.22), tint=(0.17, 0.15, 0.15), opacity=0.85))


def helios(pic, sun, strength=2.4, sky=1.0, fill=(0.012, 0.02, 0.035), look=(0, 0, 0), lamps=()):
    pic.sun(sun, HELIOS, strength)
    pic.surround(sky, look=look, flat=fill, lamps=lamps)
    return rock_material("helios")


@picture("1-1", fov=34, seed=11)
def belt_patrol(pic):
    """A Scavenger takes a navigation buoy apart, and somebody comes to look."""
    sun = unit((-0.75, 0.5, 0.05))
    stone = helios(pic, sun, 2.9, look=(10, 0, 0), lamps=[((0.6, -0.3, -0.7), (0.10, 0.16, 0.26), 60)])
    at = pic.at(0.575, 0.56, 28)
    buoy = pic.model("prop_buoy", at, (28, 6, -24), 1.15, damage=0.5, strips=0.8)
    top = buoy.point("beacon_top")[0]
    pic.dot(top, 1.8, (1.0, 0.5, 0.1), sharp=6)
    pic.dot(top, 0.5, (9.0, 5.0, 1.6), sharp=4)
    # It has the hull between its claws: the plates give way.
    thief = at + np.array((9.2, 4.6, 3.4))
    magpie = pic.model("alien_scavenger", thief, turn=aim(thief, at + (0, -0.4, 0), 18), scale=1.0, strips=1.6, engines=0.7, flame_length=0.35,
                       poses={"claw_r": pose(0.42), "claw_l": pose(-0.42)})  # fmt: skip
    pic.lamp(magpie.world((2, 6, 2)), HELIOS, 1.5, 7)
    pic.lamp(magpie.world((-3, -4, -5)), (0.55, 0.65, 1.0), 0.6, 7)
    hurt = at + (at - pic.at(0.575, 0.56, 29)) * 1.6 + np.array((1.0, 1.0, 0))
    pic.sparks(hurt, 1.2, 80, (1.0, 0.62, 0.28), seed=3, thick=0.8, way=(-0.7, 0.3, -0.4))
    pic.dot(hurt, 1.6, (1.4, 0.8, 0.35), sharp=5)
    pic.lamp(hurt - (0, 0, 0.8), (1.0, 0.7, 0.4), 3.5, 1.8)
    pic.splinters(at + (-1.5, -0.4, 0), 2.8, 18, (0.16, 0.5), "buoy", seed=5)
    ship = pic.at(0.375, 0.30, 62)
    pic.model("player_vanguard", ship, turn=aim(ship, thief + (-6, 0, 2), -44), engines=1.4)
    pic.lamp(ship + (-4, 11, -4), HELIOS, 1.5, 12)
    pic.rocks(90, stone, pic.belt(pic.at(1.15, 0.30, 90), pic.at(0.05, 0.62, 700), 60, 9), (0.6, 7.0), 3.0, avoid=[(0.38, 0.30, 0.18), (0.60, 0.5, 0.2)])
    pic.rocks(220, stone, pic.belt(pic.at(1.2, 0.36, 500), pic.at(-0.2, 0.64, 1400), 120, 16), (0.8, 9.0), 3.5, level=3)
    pic.rock(pic.at(0.99, 0.95, 26), 3.2, stone, 4)
    pic.dust(110, z=(12, 80), size=(0.003, 0.010))
    planet = pic.planet("ocean", 0.90, 0.47, 0.42, (-0.75, 0.35, -0.35), np.array(HELIOS) * 2.3, spin=(24, -17), turn=200, **EARTH)
    star = pic.star("yellow", -0.06, 0.05, 0.05, HELIOS)
    pic.sky((-26, 6, 0), 0.75, layers=[star, planet])
    return dict(focus=28, blur=0.003, shade_left=0.35, bloom=0.4)


@picture("1-2", fov=46, seed=12)
def chase(pic):
    """At full speed through the belt, right behind the courier."""
    sun = unit((0.35, 0.42, 0.85))
    stone = helios(pic, sun, 3.4, look=(170, 0, 0), lamps=[((-0.2, 0.3, -1), (0.20, 0.24, 0.32), 55)])
    prey = pic.at(0.665, 0.37, 46)
    pic.model("alien_courier", prey, (62, 9, 34), 1.9, engines=1.5, flames=0.55, flame_length=2.0, strips=1.8)
    pic.lamp(prey + (2, 8, 6), HELIOS, 3.0, 10)
    pic.lamp(prey + (-3, 7, -11), (0.55, 0.45, 0.8), 1.3, 11)
    ship = pic.at(0.435, 0.70, 31)
    pic.model("player_vanguard", ship, turn=aim(ship, prey + (3, 0, 14), -30), engines=1.4, flame_length=0.9)
    pic.lamp(ship + (3, 9, 6), HELIOS, 1.2, 9)
    for side in (-1.6, 1.6):
        pic.volley(ship + (side, 0.4, 7), prey + (side * 0.6, 1.5, 0), 3, PULSE, 4.5, 0.10, (0.25, 0.85))
    pic.explosion(pic.at(0.79, 0.27, 74), 3.0, seed=5, age=0.4, light=sun, sparks=30)
    pic.rock(pic.at(0.80, 0.24, 80), 8, stone, 2)
    for u, v, z, r, seed in ((0.02, 0.42, 26, 7.5, 1), (1.02, 0.66, 30, 8.5, 3), (0.24, 0.14, 60, 8, 0), (0.86, 0.90, 24, 3.0, 5), (0.30, 1.02, 30, 6, 4), (0.52, 0.12, 120, 9, 2)):
        pic.rock(pic.at(u, v, z), r, stone, seed)
    keep = [(0.655, 0.36, 0.15), (0.47, 0.69, 0.24)]
    pic.rocks(130, stone, pic.box((-0.1, 1.1), (-0.1, 1.1), (60, 420)), (0.8, 13.0), 2.6, avoid=keep)
    pic.rocks(260, stone, pic.box((-0.1, 1.1), (0.1, 0.9), (300, 1500)), (1.5, 18.0), 3.0, level=3, avoid=keep)
    pic.dust(330, z=(6, 60), size=(0.004, 0.018), way=(0, 0, 1), length=7, power=1.0)
    planet = pic.planet("ocean", 0.20, 0.62, 0.17, sun, np.array(HELIOS) * 2.6, spin=(24, -17), turn=40, **EARTH)
    star = pic.star("yellow", 0.88, 0.09, 0.035, HELIOS)
    pic.sky((152, -4, 0), 1.0, layers=[star, planet])
    return dict(focus=40, blur=0.004, bloom=0.4, streak=0.12, shade_left=0.25)


@picture("1-3", fov=36, seed=13)
def fuel_station(pic):
    """Station Tern in the middle of the third wave."""
    sun = unit((-0.55, 0.62, -0.35))
    helios(pic, sun, 2.0, look=(120, 0, 0), lamps=[((0.9, 0.1, 0.3), (0.30, 0.38, 0.55), 40)])
    hub = pic.at(0.665, 0.46, 300)
    station = pic.model("station_fuel", hub, (205, 0, 0), strips=1.6, damage=0.12)
    for name in ("beacon_top", "beacon_bottom", "beacon_ring_l", "beacon_ring_r"):
        pic.dot(station.point(name)[0], 9, np.array((0.2, 0.6, 1.0)) * 1.6)
    pic.lamp(hub + (0, 10, -95), (0.35, 0.65, 1.0), 0.5, 80)
    # Those who come from the left, and what is left of the first ones.
    prey = pic.at(0.47, 0.29, 105)
    claws = {"claw_r": pose(0.70), "claw_l": pose(-0.70)}
    pic.model("alien_scavenger", prey, (66, -6, -30), 1.25, strips=1.8, engines=1.4, poses=claws)
    pic.lamp(prey + (-3, 9, -3), HELIOS, 1.6, 10)
    pic.model("alien_interceptor", pic.at(0.33, 0.20, 190), (75, -6, 15), 1.25)
    pic.model("alien_scavenger", pic.at(0.86, 0.76, 130), (300, 16, -25), 1.25, strips=1.8, engines=1.4, poses=claws)
    for i in range(20):
        p = pic.at(pic.rng.uniform(0.16, 0.50), pic.rng.uniform(0.06, 0.42), pic.rng.uniform(170, 330))
        pic.model("alien_drone", p, turn=aim(p, hub + pic.rng.normal(size=3) * 30, pic.rng.uniform(-40, 40)), scale=2.0)
    for name, target, count in (((0.47, 0.29, 105), (14, 24, -40), 5), ((0.33, 0.20, 190), (-30, 8, -50), 6), ((0.86, 0.76, 130), (30, -30, -40), 4)):
        pic.volley(pic.at(*name), hub + target, count, PLASMA, 9, 0.35, (0.12, 0.85), 3)
    ship = pic.at(0.42, 0.72, 52)
    pic.model("player_vanguard", ship, turn=aim(ship, prey, 32), engines=1.3)
    pic.volley(ship + (0.5, 1.5, 6), prey, 5, PULSE, 5, 0.13, (0.1, 0.9), 1)
    pic.explosion(hub + (-34, 26, -64), 11, seed=2, age=0.3, light=sun, sparks=70)
    pic.explosion(hub + (30, -26, -62), 6, seed=4, age=0.45, light=sun, sparks=40)
    pic.explosion(pic.at(0.56, 0.12, 210), 9, seed=8, age=0.55, light=sun, sparks=50)
    pic.splinters(pic.at(0.56, 0.12, 205), 7, 16, (0.8, 2.0), "alien", seed=2)
    planet = pic.planet("ocean", 0.92, 1.16, 0.78, unit((-0.8, 0.5, 0.35)), np.array(HELIOS) * 1.5, spin=(24, -17), turn=160)
    pic.sky((-150, -2, 0), 0.9, layers=[planet])
    return dict(shade_left=0.3, bloom=0.4)


@picture("1-4", fov=40, seed=14)
def frigate(pic):
    """Under the belly of the frigate while her main gun fires."""
    sun = unit((0.65, 0.55, 0.45))
    helios(pic, sun, 3.2, look=(60, 0, 0), lamps=[((-0.7, -0.3, -0.7), (0.26, 0.20, 0.36), 50)])
    place = pic.at(0.70, 0.36, 150)
    turn = turned(236, -7, 13)
    hulk = pic.model("alien_frigate", place, turn=turn, strips=1.6, engines=1.2, part_damage={"turret_2": 0.8, "hull": 0.12})
    gun, way, _ = hulk.point("muzzle_lance")
    pic.beam(gun, gun + way * 420, 1.6, DANGER, 1.0)
    pic.dot(gun, 11, np.array(DANGER) * 1.6)
    pic.dot(gun, 3.5, (14.0, 4.0, 3.0))
    pic.lamp(gun + way * 6, (1.0, 0.12, 0.08), 2.0, 14)
    ship = pic.at(0.47, 0.66, 44)
    pic.model("player_vanguard", ship, turn=aim(ship, place + (6, -16, -30), -48), engines=1.3)
    hit = hulk.world((0, 0, 0)) + (-4, -13, -26)
    pic.volley(ship + (1, 0.6, 5), hit, 5, PULSE, 5, 0.12, (0.08, 0.9), 0.8)
    pic.explosion(hit, 6.5, seed=6, age=0.28, light=sun, sparks=80)
    pic.explosion(hulk.point("smoke_turret_4")[0], 4.0, seed=7, age=0.5, light=sun, sparks=30)
    for name, target in (("muzzle_1_l", (2, 0, 0)), ("muzzle_3_l", (-3, 2, 0)), ("muzzle_5_l", (4, -2, 0))):
        start = hulk.point(name)[0]
        pic.volley(start, ship + np.array(target) + (0, 0, -4), 4, PLASMA, 5, 0.22, (0.15, 0.95), 1.5)
    for u, v, z, roll in ((0.90, 0.72, 120, 30), (0.97, 0.63, 150, -10), (0.83, 0.80, 100, 60)):
        p = pic.at(u, v, z)
        pic.model("alien_drone", p, turn=aim(p, ship, roll), scale=1.75)
    planet = pic.planet("ocean", 0.16, 0.16, 0.30, sun, np.array(HELIOS) * 2.4, spin=(24, -17), turn=300, **EARTH)
    pic.sky((40, 24, 14), 0.9, layers=[planet])
    return dict(shade_left=0.2, bloom=0.42)


@picture("1-5", fov=36, seed=15)
def broodmother(pic):
    """She stands in front of the sun, and her swarm pours out."""
    sun = unit((0.10, 0.42, 0.9))
    helios(pic, sun, 4.2, sky=0.8, look=(0, 0, 0), lamps=[((-0.5, 0.2, -1), (0.12, 0.085, 0.17), 60), ((0, 1, 0.4), (0.8, 0.5, 0.25), 25)])
    pic.sun((-0.62, 0.62, -0.62), (0.72, 0.80, 1.0), 1.5, softness=12)
    pic.sun((0.85, 0.35, 0.25), HELIOS, 3.0, softness=2)
    place = pic.at(0.64, 0.46, 500)
    mother = pic.model("boss_broodmother", place, (217, -13, 7), strips=1.9, engines=1.0, hide=("door",))
    for i in range(1, 5):
        out, way, _ = mother.point(f"bay_exit_{i}")
        pic.dot(out, 26, np.array((1.0, 0.09, 0.72)) * 0.55)
        pic.lamp(out + way * 14, (1.0, 0.2, 0.75), 2.2, 30)
    for i in range(70):
        out, way, _ = mother.point(f"bay_exit_{i % 4 + 1}")
        k = pic.rng.random() ** 0.8
        goal = pic.at(0.36, 0.76, 110)
        p = out + way * 60 * min(k * 3, 1) + (goal - out) * k * 0.85 + pic.rng.normal(size=3) * (10 + 26 * k) * (1, 0.8, 1)
        pic.model("alien_drone", p, turn=aim(p, goal, pic.rng.uniform(-50, 50)), scale=2.2, strips=1.6, flame_length=1.6)
    ship = pic.at(0.345, 0.80, 112)
    pic.model("player_vanguard", ship, turn=aim(ship, place + (0, 30, 0), 18), engines=1.4)
    pic.lamp(pic.at(0.33, 0.66, 60), (0.4, 0.55, 0.9), 0.35, 26)
    pic.sprite(sk.cloud((1280, 640), 4.0, light=sun, light_color=(0.9, 0.75, 0.6), albedo=(0.16, 0.20, 0.26), density=0.5, coverage=0.5),
               pic.at(0.66, 0.72, 330), 190, opacity=0.55)
    laser = mother.point("muzzle_laser")[0]
    pic.dot(laser, 26, np.array((1.0, 0.09, 0.72)) * 1.5)
    star = pic.star("yellow", 0.655, 0.235, 0.12, HELIOS, corona=6.5)
    pic.sky((-32, 14, 0), 1.25, layers=[star], stars=0.8)
    return dict(shade_left=0.3, bloom=0.5, streak=0.10, exposure=1.05)


# --- chapter 2, Cryo Veil: ice in thick fog under a blue star ---------------------------------

FROST = (0.62, 0.80, 1.0)
COLD = dict(albedo=(0.30, 0.46, 0.56), light_color=(0.62, 0.80, 0.95), ambient=(0.16, 0.24, 0.30))


def cryo(pic, sun, strength=2.2, sky=1.1, look=(0, 0, 0), lamps=(), glow=0.0):
    pic.sun(sun, FROST, strength, softness=2)
    pic.surround(sky, look=look, flat=(0.01, 0.02, 0.03), lamps=lamps)
    return ice_material("ice", glow=glow)


@picture("2-1", fov=38, seed=21)
def signals(pic):
    """A watcher searches the fog; the ship hides behind the ice."""
    sun = unit((0.5, 0.6, 0.7))
    ice = cryo(pic, sun, 1.5, 0.75, look=(60, 0, 0), lamps=[((0.6, 0.9, 0.6), (0.5, 0.75, 1.0), 35)])
    eye = pic.at(0.70, 0.31, 96)
    aim_at = pic.at(0.30, 0.86, 74)
    watcher = pic.model("alien_watcher", eye, turn=aim(eye, eye + (aim_at - eye) * (1, 0.55, 1), 8), scale=1.25, strips=1.6, engines=2.2)
    lens = watcher.point("muzzle_beam")[0]
    pic.cone(lens, aim_at + (aim_at - lens) * 0.5, 2.6, 30, (0.72, 0.86, 1.0), tail=1.1, sharp=2.2)
    pic.cone(lens, aim_at, 1.6, 11, (0.75, 0.88, 1.0), tail=1.5, sharp=2.5)
    pic.dot(lens - (0, 0, 2), 13, (0.75, 0.88, 1.0), sharp=5)
    pic.dot(lens - (0, 0, 2), 4.5, (12.0, 14.0, 16.0), sharp=5)
    pic.lamp(lens + unit(aim_at - lens) * 8, (0.75, 0.88, 1.0), 2.5, 22)
    # Cover: a dark block in front, the ship in its shadow.
    pic.rock(pic.at(0.27, 0.93, 40), 9.5, ice, 1, ice=True, level=7)
    pic.rock(pic.at(0.60, 1.02, 52), 9, ice, 2, ice=True, level=7)
    ship = pic.at(0.455, 0.735, 46)
    pic.model("player_vanguard", ship, (58, 4, -16), engines=0.35, strips=0.7, flame_length=0.3)
    pic.lamp(ship + (-4, 7, 5), FROST, 0.9, 9)
    probe = pic.at(0.90, 0.60, 88)
    sensor = pic.model("prop_probe", probe, (220, 10, 24), scale=1.2, strips=1.2, damage=0.35)
    pic.dot(sensor.point("beacon_top")[0], 3, (0.6, 2.4, 3.2))
    pic.rocks(60, ice, pic.box((-0.1, 1.1), (0.0, 1.0), (80, 420)), (1.5, 16), 2.2, ice=True, avoid=[(0.70, 0.31, 0.26), (0.45, 0.72, 0.18), (0.88, 0.62, 0.12), (0.5, 0.5, 0.12)])
    fog(pic, 0.78, 0.62, 128, 90, 3.0, 0.5, look=COLD)
    fog(pic, 0.25, 0.35, 150, 110, 5.0, 0.55, look=COLD)
    pic.dust(260, z=(8, 70), size=(0.004, 0.014), power=0.8)
    pic.sky((70, 4, 0), 0.62, stars=0.4)
    return dict(haze=230, haze_gain=0.9, focus=70, blur=0.003, shade_left=0.35, bloom=0.45, exposure=1.05)


@picture("2-2", fov=36, seed=22)
def rescue(pic):
    """The Halcyon sits in the ice like a cork, and the first piece bursts."""
    sun = unit((-0.45, 0.65, 0.35))
    ice = cryo(pic, sun, 2.6, 1.0, look=(20, 0, 0), glow=0.8)
    pic.sun((-0.5, 0.3, -0.8), FROST, 0.9, softness=5)
    place = pic.at(0.665, 0.47, 112)
    hulk = pic.model("ship_freighter", place, (232, -13, 12), livery="freighterFrost", strips=1.2, engines=0.0, part_damage={"engine_l": 0.3})
    pic.lamp(hulk.point("light_bridge")[0] + (0, 5, -5), (1.0, 0.72, 0.4), 1.6, 9)
    clear = ice_material("clear", base=(0.26, 0.5, 0.74), tint=(0.03, 0.16, 0.34), glow=1.8)
    for p, r, seed in (((2, -16, -30), 17, 3), ((14, -13, 4), 11, 1), ((-12, -15, 20), 13, 4), ((-14, 0, -46), 13, 2), ((8, 7, -36), 9, 5), ((-2, -19, 0), 15, 0), ((5, -9, 42), 9.5, 6), ((-12, 6, 6), 7, 7)):
        pic.rock(hulk.world(p), r, clear if seed % 2 else ice, seed, ice=True, level=7)
    ship = pic.at(0.315, 0.235, 52)
    hit = hulk.world((3, -4, 44)) + (-1, 2, -9)
    pic.model("player_vanguard", ship, turn=aim(ship, hit + (6, 0, 0), -44), engines=1.1, flame_length=0.7)
    pic.lamp(ship + (-7, -4, -11), (0.75, 0.88, 1.0), 1.0, 11)
    pic.volley(ship + (0.5, -0.5, 6), hit, 6, PULSE, 5.5, 0.15, (0.06, 0.95), 0.6)
    burst = sk.cloud((800, 800), 8.0, sun, (1.3, 1.5, 1.7), (0.75, 0.88, 1.0), (0.35, 0.45, 0.55), density=1.3, coverage=0.75, detail=1.7, wisps=0.2)
    pic.sprite(burst, hit, 26, opacity=0.95)
    pic.dot(hit - (0, 0, 4), 11, (0.7, 1.4, 2.6))
    pic.dot(hit - (0, 0, 4), 3.5, (8, 11, 14))
    pic.lamp(hit + (0, 2, -7), (0.6, 0.82, 1.0), 3.0, 12)
    pic.sparks(hit, 6, 60, (0.6, 0.85, 1.0), seed=4)
    pic.rocks(46, clear, lambda rng: hit + rng.normal(size=3) * (9, 9, 7) + (-4, 4, -6), (0.15, 1.7), 2.6, ice=True, level=3)
    pic.rock(pic.at(0.02, 0.95, 40), 8.5, ice, 2, ice=True, level=7)
    pic.rock(pic.at(1.02, 0.12, 70), 9, ice, 6, ice=True, level=7)
    pic.rocks(110, ice, pic.box((-0.1, 1.1), (-0.05, 1.05), (110, 620)), (1.0, 22), 3.0, ice=True, avoid=[(0.66, 0.48, 0.44), (0.33, 0.25, 0.24)])
    fog(pic, 0.50, 0.88, 105, 70, 4.0, 0.6, look=COLD)
    fog(pic, 0.85, 0.22, 240, 150, 6.0, 0.5, look=COLD)
    pic.dust(200, z=(8, 80), size=(0.004, 0.012), power=0.9)
    pic.sky((-10, 4, 0), 0.85, stars=0.4)
    return dict(haze=380, haze_gain=1.0, shade_left=0.35, bloom=0.4)


@picture("2-3", fov=40, seed=23)
def phantoms(pic):
    """The sweep of a buoy tears the cloaks off a pack that was already there."""
    sun = unit((0.3, 0.5, 0.8))
    ice = cryo(pic, sun, 1.6, 0.7, look=(190, 0, 0), lamps=[((0.9, -0.2, -0.3), (0.10, 0.34, 0.42), 45), ((-0.4, 0.8, -0.2), (0.25, 0.34, 0.5), 45)])
    buoy = pic.at(0.90, 0.80, 74)
    sensor = pic.model("prop_sensor", buoy, (30, 8, 12), scale=1.0, strips=2.0)
    light = sensor.point("light_sweep")[0]
    pic.dot(light, 11, (0.3, 1.5, 2.0))
    pic.dot(light, 2.8, (6, 14, 16))
    pic.lamp(light + (-5, 6, -6), (0.25, 0.85, 1.0), 3.0, 20)
    for radius, power in ((20, 1.1), (41, 1.6), (42.5, 0.6), (62, 0.55)):
        pic.ring(light, radius, radius * 0.035, np.array((0.16, 0.85, 1.0)) * power, normal=(0.16, 1, -0.34))
    hunter = pic.at(0.635, 0.39, 28)
    pic.model("alien_phantom", hunter, turn=turned(224, -34, 22), strips=3.4, engines=1.5, scale=1.05)
    pic.lamp(hunter + (3, 6, 7), (0.45, 0.72, 1.0), 1.8, 9)
    pic.lamp(hunter + (8, -4, -2), (0.2, 0.85, 1.0), 1.0, 8)
    veil = glow_material("veil", (0.34, 0.30, 1.0), 1.2, rim=3.0)
    second, third = pic.at(0.80, 0.24, 62), pic.at(0.43, 0.20, 74)
    pic.model("alien_phantom", second, turn=aim(second, pic.at(0.45, 0.65, 30), -34), strips=4.5, engines=1.5, scale=1.25)
    pic.model("alien_phantom", third, turn=aim(third, pic.at(0.42, 0.75, 34), 22), ghost=veil, flames=0, scale=1.25)
    ship = pic.at(0.40, 0.76, 38)
    pic.model("player_vanguard", ship, turn=aim(ship, buoy + (0, 0, 40), -30), engines=1.3)
    pic.lamp(ship + (4, 7, 0), (0.3, 0.8, 1.0), 0.9, 9)
    pic.rocks(70, ice, pic.box((-0.1, 1.1), (-0.05, 1.05), (70, 460)), (1.2, 18), 2.4, ice=True, avoid=[(0.62, 0.40, 0.34), (0.4, 0.75, 0.2), (0.9, 0.8, 0.12), (0.8, 0.24, 0.16), (0.43, 0.2, 0.12)])
    fog(pic, 0.55, 0.62, 95, 80, 9.0, 0.5, look=COLD)
    fog(pic, 0.18, 0.30, 130, 110, 2.0, 0.5, look=COLD)
    pic.dust(240, z=(8, 60), size=(0.004, 0.012), power=0.7, colour=(0.5, 0.85, 1.0))
    pic.sky((205, -2, 0), 0.55, stars=0.4)
    return dict(haze=210, haze_gain=0.85, focus=30, blur=0.003, shade_left=0.35, bloom=0.42, exposure=1.05)


@picture("2-4", fov=42, seed=24)
def jammer(pic):
    """One dish is gone, and the mast gathers its answer."""
    sun = unit((-0.6, 0.35, 0.55))
    ice = cryo(pic, sun, 2.4, 0.9, look=(100, 0, 0))
    place = pic.at(0.655, 0.50, 168)
    turn = turned(212, 20, -7)
    mast = pic.model("alien_jammer", place, turn=turn, strips=1.8, hide=("dish_3",), part_damage={"hull": 0.2}, poses={"dish_1": pose(0.5), "dish_2": pose(-0.6)})
    core = mast.point("light_core")[0]
    pic.lamp(core + (0, 6, -14), (0.55, 0.68, 1.0), 3.0, 18)
    pic.dot(core, 26, (0.5, 0.7, 1.6))
    for i, name in enumerate(("smoke_dish_1", "smoke_dish_2")):
        pic.bolt(core, mast.point(name)[0], 0.35, (0.5, 0.62, 1.0), 0.8, seed=i + 3, branches=3, depth=6)
    pic.bolt(core, mast.world((0, 34, 0)), 0.3, (0.5, 0.62, 1.0), 0.8, seed=9, branches=4, depth=6)
    shell = glow_material("pulse", DANGER, 0.42, rim=4.5)
    ball, faces = ball_points(6)
    pic.add("pulse", ball * 52, faces, shell, place=mast.world((0, 0, 0)))
    pic.explosion(mast.point("smoke_dish_3")[0], 8.5, seed=3, age=0.3, light=sun, sparks=80)
    pic.splinters(mast.point("smoke_dish_3")[0], 9, 18, (0.8, 2.6), "alienFrost", seed=4)
    ship = pic.at(0.405, 0.735, 46)
    pic.model("player_vanguard", ship, (236, 6, 30), engines=1.5, flame_length=1.3)
    pic.lamp(ship + (-7, 8, -6), FROST, 1.4, 10)
    for u, v, z, yaw in ((0.86, 0.82, 105, 262), (0.93, 0.72, 135, 255), (0.80, 0.90, 88, 268)):
        pic.model("alien_drone", pic.at(u, v, z), (yaw, 6, 20), scale=1.75)
    pic.rock(pic.at(0.06, 0.10, 60), 10, ice, 4, ice=True, level=7)
    pic.rocks(80, ice, pic.box((-0.1, 1.1), (-0.05, 1.05), (120, 560)), (1.5, 26), 2.3, ice=True, avoid=[(0.655, 0.45, 0.42), (0.4, 0.72, 0.2)])
    fog(pic, 0.60, 0.92, 110, 80, 16.0, 0.65, look=COLD)
    fog(pic, 0.32, 0.42, 210, 150, 7.0, 0.55, look=COLD)
    pic.dust(200, z=(8, 80), size=(0.004, 0.012), power=0.8)
    pic.sky((120, 10, 0), 0.72, stars=0.4)
    return dict(haze=330, haze_gain=0.95, shade_left=0.3, bloom=0.42)


@picture("2-5", fov=42, seed=25)
def leviathan(pic):
    """Six hundred metres of serpent come out of the fog, mouth first."""
    sun = unit((0.35, 0.62, 0.70))
    ice = cryo(pic, sun, 3.4, 0.85, look=(0, 0, 0), lamps=[((-0.7, 0.1, -0.7), (0.16, 0.24, 0.34), 60)], glow=0.5)
    path = [pic.at(0.60, 0.50, 136), pic.at(0.77, 0.45, 180), pic.at(0.96, 0.40, 240), pic.at(1.0, 0.17, 300), pic.at(0.80, 0.075, 350),
            pic.at(0.55, 0.13, 400), pic.at(0.38, 0.27, 460), pic.at(0.25, 0.20, 520), pic.at(0.10, 0.10, 600), pic.at(-0.1, 0.05, 700)]
    links = serpent(path)
    gape = {"jaw_r": pose(0.62, 0.32), "jaw_l": pose(-0.62, 0.32), "jaw_upper": pose(0, -0.26)}
    place, turn = links[0]
    ship = pic.at(0.255, 0.56, 78)
    turn = aim(place, pic.at(0.40, 0.62, 40), 12)
    head = pic.model("boss_leviathan", place, turn=turn, strips=1.7, part_strips={"core": 0.8}, poses=gape)
    for i, (p, m) in enumerate(links[1:]):
        lit = i % 2 == 1
        name = "boss_leviathan_tail" if i == 13 else "boss_leviathan_body"
        pic.model(name, p, turn=m, strips=2.2, hide=() if lit else ("joint", "iris"), poses={"iris": pose(roll=0.26)} if lit else None, flames=0)
        if lit:
            pic.lamp(p + (0, 0, -24), (0.5, 0.68, 1.0), 1.4, 20)
    maw = head.point("light_core")[0]
    pic.lamp(maw + turn[:, 2] * 14, (0.55, 0.75, 1.0), 2.5, 16)
    mouth = head.point("muzzle_mouth")[0]
    breath = sk.cloud((1000, 520), 6.0, (0.2, 0.6, 0.5), (0.9, 1.05, 1.2), (0.5, 0.75, 0.95), (0.20, 0.32, 0.42), density=0.8, coverage=0.7, wisps=0.7)
    pic.sprite(breath, mouth + turn[:, 2] * 15, 26, spin=24, opacity=0.6)
    pic.model("player_vanguard", ship, turn=aim(ship, place + (-20, 24, 0), -34), engines=1.4)
    pic.lamp(ship + (5, 9, -3), (0.70, 0.85, 1.0), 1.8, 11)
    for u, v, z, r, seed in ((0.06, 1.02, 60, 14, 1), (0.93, 0.98, 70, 13, 3), (0.20, 0.20, 180, 22, 5), (0.74, 0.92, 130, 14, 0)):
        pic.rock(pic.at(u, v, z), r, ice, seed, ice=True, level=7)
    pic.rocks(120, ice, lambda rng: links[rng.integers(3, 12)][0] + rng.normal(size=3) * 45, (0.8, 12), 3.0, ice=True, avoid=[(0.60, 0.46, 0.34), (0.35, 0.72, 0.16)])
    fog(pic, 0.70, 0.66, 200, 150, 3.0, 0.5, look=COLD)
    fog(pic, 0.30, 0.55, 300, 210, 8.0, 0.55, look=COLD)
    pic.dust(260, z=(10, 90), size=(0.004, 0.013), power=0.9)
    star = pic.star("blue", 0.83, 0.06, 0.055, (0.58, 0.77, 1.0), corona=6, gain=0.8)
    pic.sky((20, 6, 0), 0.8, layers=[star], stars=0.3)
    return dict(haze=620, haze_gain=0.9, shade_left=0.35, bloom=0.42, exposure=1.05)


# --- chapter 3, Ember Forge: black iron and smoke in front of a dying star --------------------

EMBER = (1.0, 0.42, 0.18)
MOLTEN = (1.0, 0.24, 0.03)
SOOT = dict(albedo=(0.055, 0.032, 0.026), light_color=(2.6, 0.9, 0.32), ambient=(0.20, 0.06, 0.025))


def ember(pic, sun, strength=3.0, sky=1.0, look=(0, 0, 0), lamps=(), scale=1.0):
    pic.sun(sun, EMBER, strength, softness=6)
    pic.surround(sky, look=look, flat=(0.010, 0.004, 0.003), lamps=lamps)
    return rock_material("ember", (0.052, 0.043, 0.040), (0.13, 0.07, 0.05), glow=(1.0, 0.17, 0.018), scale=scale)


def cinders(pic, count=260, z=(8, 90), way=None, length=0.0, power=1.0):
    pic.dust(count, z=z, size=(0.003, 0.012), colour=(3.2, 1.1, 0.28), way=way, length=length, power=power)


@picture("3-1", fov=44, seed=31)
def convoy(pic):
    """The storm goes by on both sides of the rock, and three freighters wait in its shadow."""
    sun = unit((0.12, 0.30, 0.95))
    stone = ember(pic, sun, 7.0, 0.5, look=(-20, 0, 0), lamps=[((-0.4, 0.4, -1), (0.12, 0.10, 0.12), 60), ((0.9, 0.1, 0.5), (1.6, 0.55, 0.2), 22), ((-0.9, 0.1, 0.5), (1.2, 0.4, 0.15), 22)])
    glare = pic.at(0.64, 0.30, 900)
    pic.rock(pic.at(0.64, 0.37, 430), 118, stone, 4, turn=turned(20, 10, 30), level=7, stretch=(1.18, 0.92, 1))
    # The stream: long rays that the rock cuts, seen from inside its shadow.
    rng = pic.rng
    for _ in range(150):
        a = rng.uniform(0, 2 * math.pi)
        r = rng.uniform(1.0, 2.1) ** 1.2 * 118
        side = np.array((math.cos(a) * 1.15, math.sin(a) * 0.9, 0)) * r
        far = pic.at(0.64, 0.37, 430) + side
        near = far + (far - glare) * rng.uniform(0.35, 0.75)
        if near[2] < 12:
            near = far + (near - far) * ((far[2] - 12) / (far[2] - near[2]))
        k = rng.random()
        pic.cone(far, near, 1.2 + 2 * k, 3 + 6 * k, np.array((1.0, 0.22 + 0.12 * k, 0.045)) * rng.uniform(0.15, 0.7), tail=1.5, sharp=3, pieces=8)
    ships = (((0.615, 0.60, 170), (68, -10, -14)), ((0.79, 0.44, 250), (62, -8, -8)), ((0.50, 0.41, 285), (72, -8, -10)))
    for (u, v, z), heading in ships:
        hulk = pic.model("ship_freighter", pic.at(u, v, z), heading, strips=2.4, engines=0.5, flames=0.35, flame_length=0.35)
        for name in ("beacon_bridge", "beacon_stern", "beacon_rack_l", "beacon_rack_r"):
            pic.dot(hulk.point(name)[0], 3.2, (2.4, 1.3, 0.35))
        pic.lamp(hulk.world((34, 40, 10)), (0.95, 0.72, 0.55), 0.8, 42)
        pic.lamp(hulk.world((-40, 20, 30)), (1.0, 0.45, 0.2), 0.8, 40)
    ship = pic.at(0.435, 0.745, 52)
    pic.model("player_vanguard", ship, (16, 7, -20), engines=1.1)
    pic.lamp(ship + (-9, 8, -4), (1.0, 0.55, 0.3), 0.9, 12)
    pic.rocks(90, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (200, 800)), (2, 24), 2.6, avoid=[(0.64, 0.42, 0.42), (0.43, 0.74, 0.2)])
    cinders(pic, 300, way=(0, 0.02, -1), length=5)
    star = pic.star("red", 0.64, 0.30, 0.20, (1.0, 0.36, 0.14), corona=3.4, gain=1.5)
    pic.sky((-20, -4, 0), 1.0, layers=[star], stars=0.4)
    return dict(shade_left=0.3, bloom=0.42, streak=0.05)


@picture("3-2", fov=38, seed=32)
def bombers(pic):
    """Three beetles and their torpedoes on the way to the tankers."""
    sun = unit((-0.72, 0.36, 0.25))
    stone = ember(pic, sun, 4.2, 1.0, look=(80, 0, 0), lamps=[((0.6, 0.6, -0.6), (0.24, 0.20, 0.30), 55)])
    goal = pic.at(0.47, 0.34, 420)
    lead = pic.at(0.665, 0.50, 66)
    for (u, v, z), roll, bay in (((0.665, 0.50, 66), 14, 1.6), ((0.875, 0.30, 112), -8, 1.4), ((0.80, 0.80, 92), 22, 1.4)):
        p = pic.at(u, v, z)
        beast = pic.model("alien_bomber", p, turn=turned(306, 6, roll), scale=1.15, strips=1.7 * bay, engines=1.3)
        belly = beast.point("muzzle_bay")[0]
        pic.lamp(belly + (0, -5, -4), (1.0, 0.16, 0.8), 1.5, 9)
        fish = belly + unit(goal - p) * 34 + (0, -4, 0)
        pic.dot(fish, 4.6, np.array((1.0, 0.12, 0.8)) * 2.2)
        pic.dot(fish, 1.3, (15, 9, 14))
        pic.streak(fish, belly, 0.9, np.array((1.0, 0.14, 0.85)) * 3, tail=1.3)
    for u, v, z, yaw in ((0.40, 0.33, 360, 84), (0.20, 0.45, 520, 76), (0.51, 0.20, 640, 95)):
        tank = pic.model("ship_tanker", pic.at(u, v, z), (yaw, 6, 6), strips=3, engines=0.2, flames=0)
        for name in ("beacon_bridge", "beacon_stern"):
            pic.dot(tank.point(name)[0], 5, (2.0, 1.2, 0.4))
    hurt = pic.at(0.415, 0.335, 340)
    pic.explosion(hurt, 15, seed=3, age=0.4, light=sun, sparks=50)
    ship = pic.at(0.375, 0.705, 44)
    pic.model("player_vanguard", ship, turn=aim(ship, lead + (-8, 2, 0), -30), engines=1.4)
    pic.volley(ship + (3, 0, 5), lead + (-5, -2, -3), 5, PULSE, 4.5, 0.12, (0.06, 0.82), 0.6)
    pic.explosion(lead + (-8, 1.5, -7), 3.0, seed=9, age=0.25, light=sun, sparks=60)
    pic.rocks(110, stone, pic.box((-0.1, 1.1), (0.45, 1.1), (160, 900)), (2, 30), 2.6, avoid=[(0.66, 0.50, 0.3), (0.38, 0.7, 0.2), (0.4, 0.33, 0.12), (0.2, 0.45, 0.1)])
    fog(pic, 0.22, 0.88, 260, 260, 4.0, 0.7, light=sun, look=SOOT)
    fog(pic, 0.92, 0.62, 330, 260, 6.0, 0.6, light=sun, look=SOOT)
    cinders(pic, 200)
    world = pic.planet("lava", 0.14, 0.13, 0.30, unit((-0.8, 0.3, 0.1)), np.array(EMBER) * 2.4, turn=80, spin=(10, 14), offset=(24, -9, 31))
    pic.sky((95, 10, 0), 1.0, layers=[world], stars=0.5)
    return dict(shade_left=0.3, bloom=0.42)


@picture("3-3", fov=40, seed=33)
def smelters(pic):
    """A smelter at full heat, seen from under its open furnace."""
    sun = unit((0.7, 0.30, 0.55))
    stone = ember(pic, sun, 5.0, 1.3, look=(150, 0, 0), lamps=[((-0.8, 0.3, -0.5), (0.75, 0.42, 0.32), 45)])
    place = pic.at(0.655, 0.535, 310)
    heat = {"cooler_1": 2.6, "cooler_2": 0.9, "cooler_3": 2.4, "cooler_4": 1.8}
    works = pic.model("alien_smelter", place, turn=turned(24, 26, 7), strips=2.4, part_strips=heat, hide=("furnace_shutter",), part_damage={"cooler_2": 0.75})
    fire = works.point("light_furnace")[0]
    pic.lamp(fire + (0, -10, -14), (1.0, 0.5, 0.16), 7.0, 30)
    pic.dot(fire, 40, np.array(MOLTEN) * 1.0)
    # Without a rim of light it would sink into the sky.
    pic.lamp(place + (70, 60, 90), (1.0, 0.62, 0.34), 34.0, 60)
    pic.lamp(place + (-80, 10, -60), (0.55, 0.62, 0.8), 9.0, 60)
    slag, way, _ = works.point("muzzle_slag")
    for i in range(7):
        size = 12 + i * 7
        spot = slag + np.array((3 + i * i * 1.9, 9 + i * 11, i * 3))
        pic.sprite(sk.fireball(512, 20 + i, 0.55 + i * 0.07, light=sun, light_color=(1.6, 0.6, 0.25), smoke=(0.05, 0.035, 0.03)), spot, size * 2.8, spin=i * 60, opacity=0.95 - i * 0.07)
    pic.sparks(slag, 11, 70, (1.0, 0.45, 0.1), seed=2, way=way * 1.4)
    for i in range(3):
        drop = slag + np.array((-8 - i * 26, 14 - i * i * 8 + i * 14, -20 - i * 16))
        pic.model("slag_ball", drop, tuple(pic.rng.uniform(0, 360, 3)), 0.8, strips=1.6)
        pic.streak(drop, drop + (13, 4 + 4 * i, 8), 3.4, np.array(MOLTEN) * 1.5, tail=1.4)
    burst = works.point("smoke_cooler_2")[0]
    pic.explosion(burst, 14, seed=5, age=0.35, light=sun, sparks=70)
    shade = pic.at(0.905, 0.20, 620)
    pic.model("alien_sunshade", shade, turn=turned(52, -6, 20), strips=1.4, scale=0.8)
    ship = pic.at(0.415, 0.665, 54)
    pic.model("player_vanguard", ship, turn=aim(ship, burst + (0, 0, -20), -36), engines=1.4)
    pic.lamp(ship + (8, 6, 4), (1.0, 0.5, 0.2), 1.3, 12)
    pic.volley(ship + (3, 1, 6), burst, 6, PULSE, 7, 0.17, (0.05, 0.92), 1)
    pic.rocks(100, stone, pic.box((-0.1, 1.1), (0.5, 1.1), (180, 900)), (2, 34), 2.6, avoid=[(0.655, 0.45, 0.42), (0.41, 0.67, 0.2)])
    pic.rock(pic.at(0.04, 0.98, 60), 13, stone, 3, level=7)
    fog(pic, 0.45, 0.90, 330, 300, 7.0, 0.75, light=sun, look=SOOT)
    cinders(pic, 260)
    star = pic.star("red", 1.02, 0.42, 0.16, (1.0, 0.36, 0.14), corona=3.4)
    pic.sky((-150, 0, 0), 1.3, layers=[star], stars=0.5)
    return dict(shade_left=0.3, bloom=0.42, haze=1500, exposure=1.15)


@picture("3-4", fov=46, seed=34)
def wave(pic):
    """Ahead of the fire: the last pod is in tow, and the shadow of the Anvil is close."""
    sun = unit((0.55, 0.15, 0.85))
    stone = ember(pic, sun, 8.0, 0.5, look=(40, 0, 0), lamps=[((0.5, 0.1, 0.9), (5.0, 1.9, 0.6), 42), ((-0.7, 0.4, -0.7), (0.10, 0.09, 0.12), 60)])
    wall = sk.fire_front((1600, 900) if pic.quality == "final" else (800, 450), 3.0, way=(-0.86, 0.10, -0.5), at=0.05, bend=0.10, scale=0.9)
    pic.sprite(wall, pic.at(0.66, 0.46, 900), pic.span(900) * 1.28, power=1.5)
    tongues = sk.fire_front((1024, 576), 8.0, way=(-0.92, -0.12, -0.35), at=-0.55, bend=0.3, scale=1.5)
    pic.sprite(tongues, pic.at(0.92, 0.70, 260), pic.span(260) * 0.9, power=1.4)
    ship = pic.at(0.505, 0.575, 38)
    hull = pic.model("player_vanguard", ship, (232, -3, 30), engines=1.6, flame_length=1.5)
    pic.lamp(ship + (9, 5, 12), (1.0, 0.55, 0.2), 4.5, 12)
    pic.lamp(ship + (-5, 10, -9), (0.7, 0.62, 0.7), 1.1, 11)
    pod = pic.at(0.625, 0.47, 52)
    pic.model("prop_escape_pod", pod, (225, 12, 25), 0.95, strips=1.5)
    pic.lamp(pod + (6, 4, 8), (1.0, 0.55, 0.2), 4.0, 8)
    tail = hull.world((0, 0, -6))
    line = curve([tail, (tail + pod) / 2 + (0, -0.8, 0), pod], 40)
    pic.ribbon(line, 0.07, (1.2, 5.0, 7.0), sharp=2)
    pic.ribbon(line, 0.42, (0.10, 0.55, 0.85), sharp=4)
    pic.model("prop_escape_pod", pic.at(0.80, 0.30, 130), (200, 30, 60), 1.2, strips=1.5)
    pic.rock(pic.at(-0.04, 0.60, 74), 25, stone, 2, turn=turned(40, 20, 10), level=7)
    pic.rocks(70, stone, pic.box((-0.05, 0.85), (-0.05, 1.05), (90, 700)), (1, 20), 3.0, avoid=[(0.50, 0.57, 0.30), (0.62, 0.47, 0.15), (0.28, 0.4, 0.2)])
    cinders(pic, 260, way=(0.75, 0.05, 0.6), length=3, power=1.3)
    pic.sky((30, 0, 0), 0.8, stars=0.5)
    return dict(shade_left=0.35, bloom=0.4, exposure=0.95, focus=44, blur=0.002)


@picture("3-5", fov=40, seed=35)
def forge_titan(pic):
    """Three hundred and fifty metres of factory lift the hammer."""
    sun = unit((0.42, 0.38, 0.82))
    stone = ember(pic, sun, 6.5, 0.8, look=(-30, 0, 0), lamps=[((-0.9, 0.2, -0.3), (0.34, 0.15, 0.10), 50)])
    place = pic.at(0.635, 0.50, 610)
    turn = turned(206, 15, -3)
    raise_ = pose(0.10, -1.15, 0.0)
    titan = pic.model("boss_forge_titan", place, turn=turn, strips=1.7, part_strips={"plate_1": 3.2, "furnace": 2.2}, engines=1.3,
                      poses={"arm_r": raise_, "hammer": raise_, "head": pose(0.25, 0.16), "shutter_r": pose(1.75), "shutter_l": pose(-1.75), "ladle": pose(0, 0.35)})  # fmt: skip
    chest = titan.point("light_furnace")[0]
    pic.lamp(chest + (0, 0, -30), (1.0, 0.48, 0.15), 6.0, 60)
    pic.dot(chest - (0, 0, 60), 60, np.array(MOLTEN) * 0.35)
    for name, seed in (("smoke_chimney_l", 1), ("smoke_chimney_r", 4)):
        top = titan.point(name)[0]
        for i in range(6):
            spot = top + np.array((i * 15 + (3 if seed == 1 else -8), 16 + i * 24, 10 + i * 12))
            pic.sprite(sk.fireball(384, seed * 9 + i, 0.62 + i * 0.07, light=sun, light_color=(2.0, 0.75, 0.3), smoke=(0.05, 0.035, 0.03)), spot, 66 + i * 24, spin=i * 50 + seed * 30, opacity=0.95 - i * 0.09)
        pic.sparks(top, 16, 40, (1.0, 0.45, 0.1), seed=seed, way=(0, 2, 0))
    # The hammer hangs above everything: magnets and lightning.
    hammer_at = titan.posed("muzzle_hammer", "hammer", raise_)[0]
    pic.lamp(hammer_at + (0, -20, -20), (0.4, 0.55, 1.0), 4.0, 50)
    pic.dot(hammer_at, 50, (0.35, 0.6, 1.8))
    for i in range(5):
        a = i * 1.3
        pic.bolt(hammer_at, hammer_at + np.array((math.cos(a) * 60, math.sin(a) * 60, -30)), 0.8, (0.45, 0.6, 1.0), 0.8, seed=i + 2, branches=3, depth=6)
    for (u, v, z), r, seed in (((0.56, 1.05, 440), 62, 3), ((0.80, 1.06, 480), 74, 5), ((0.12, 0.98, 210), 30, 1)):
        pic.rock(pic.at(u, v, z), r, stone, seed, level=7)
    ship = pic.at(0.385, 0.62, 118)
    pic.model("player_vanguard", ship, turn=aim(ship, titan.world((0, 40, 40)), -28), engines=1.5, flame_length=1.4)
    pic.lamp(ship + (12, 9, 4), (1.0, 0.5, 0.2), 1.5, 14)
    pic.volley(ship + (2, 1, 8), titan.world((-28, 40, 48)), 6, PULSE, 13, 0.32, (0.04, 0.85), 3)
    pic.rocks(110, stone, pic.box((-0.1, 1.1), (0.3, 1.1), (300, 1400)), (3, 44), 2.6, avoid=[(0.62, 0.45, 0.5), (0.38, 0.62, 0.14)])
    fog(pic, 0.62, 0.98, 400, 330, 5.0, 0.8, light=sun, look=SOOT)
    fog(pic, 0.24, 0.80, 700, 520, 9.0, 0.7, light=sun, look=SOOT)
    cinders(pic, 320, z=(10, 200))
    star = pic.star("red", 0.80, 0.22, 0.19, (1.0, 0.36, 0.14), corona=3.4)
    pic.sky((-25, 6, 0), 1.0, layers=[star], stars=0.4)
    return dict(shade_left=0.3, bloom=0.42, haze=1700, haze_gain=1.0)


# --- chapter 4, Verdant Maw: something is alive in this green light ---------------------------

MOSS = (0.90, 1.0, 0.58)
SPORES = dict(albedo=(0.20, 0.34, 0.09), light_color=(1.1, 1.25, 0.6), ambient=(0.10, 0.17, 0.05))


def verdant(pic, sun, strength=2.4, sky=1.0, look=(0, 0, 0), lamps=()):
    pic.sun(sun, MOSS, strength, softness=2)
    pic.surround(sky, look=look, flat=(0.006, 0.012, 0.007), lamps=lamps)
    return rock_material("growth", (0.075, 0.085, 0.05), (0.2, 0.06, 0.08), growth=(0.22, 1.1, 0.24))


def mine(pic, place, scale=1.6):
    pic.model("alien_mine", place, tuple(pic.rng.uniform(0, 360, 3)), scale, livery="alienFlesh", strips=2.2, flames=0)
    pic.dot(place, 4.2 * scale, np.array(GREEN) * 0.45)


@picture("4-1", fov=40, seed=41)
def nests(pic):
    """The ring of mines goes off in a chain, and the bud lies bare."""
    sun = unit((0.45, 0.65, 0.55))
    stone = verdant(pic, sun, 3.0, 1.0, look=(30, 0, 0), lamps=[((-0.7, 0.2, -0.6), (0.20, 0.10, 0.14), 55)])
    pic.sun((-0.5, 0.5, -0.8), (0.75, 0.9, 0.65), 0.55, softness=20)
    place = pic.at(0.665, 0.60, 285)
    turn = turned(10, 50, -8)
    heart = spore_nest(pic, place, turn, 1.0, 0.85, seed=2)
    pic.lamp(heart + turn @ np.array((0, 34, -26)), (1.0, 0.5, 0.12), 3.5, 40)
    pic.dot(heart, 52, np.array(AMBER) * 0.8)
    ring = [place + turn @ np.array((math.cos(a) * 104, 10 + 6 * math.sin(3 * a), math.sin(a) * 104)) for a in np.radians(np.arange(0, 360, 18))]
    for i, p in enumerate(ring):
        if i in (9, 10, 11, 12):
            pic.explosion(p, (15, 19, 14, 9)[i - 9], seed=i, age=(0.62, 0.42, 0.25, 0.1)[i - 9], light=sun, sparks=50, smoke=(0.05, 0.07, 0.03), lamp=1.2)
        else:
            mine(pic, p, 2.0)
    pic.ring(place + turn @ np.array((-104, 10, 0)), 74, 3.4, (0.5, 0.9, 0.35), normal=turn[:, 1], sharp=2.6, arc=(0, 360))
    for u, v, z, h, seed, share in ((0.80, 0.76, 330, 190, 3.0, 0.8), (0.66, 0.30, 360, 210, 6.0, 0.7), (0.90, 0.36, 215, 120, 8.0, 0.55), (0.33, 0.80, 190, 110, 11.0, 0.5)):
        fog(pic, u, v, z, h, seed, share, light=sun, look=SPORES)
    ship = pic.at(0.385, 0.29, 60)
    pic.model("player_vanguard", ship, (66, -14, -40), engines=1.4)
    pic.lamp(ship + (3, 9, 4), MOSS, 1.5, 11)
    pic.rocks(90, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (140, 900)), (2, 34), 2.6, avoid=[(0.66, 0.5, 0.46), (0.4, 0.3, 0.18)])
    pic.rock(pic.at(0.0, 0.92, 70), 16, stone, 2, level=7)
    pic.dust(260, colour=(0.5, 1.0, 0.35), power=0.8, z=(8, 120))
    pic.sky((30, 4, 0), 1.1, stars=0.5)
    return dict(shade_left=0.3, bloom=0.42, haze=900)


@picture("4-2", fov=36, seed=42)
def samples(pic):
    """Close beside a Grazer that has all the time in the world."""
    sun = unit((-0.30, 0.70, 0.62))
    stone = verdant(pic, sun, 3.6, 1.2, look=(-60, 0, 0), lamps=[((0.3, 0.2, -1), (0.12, 0.22, 0.14), 60), ((0.2, -1, 0.1), (0.24, 0.08, 0.13), 50)])
    pic.sun((-0.55, 0.55, -0.7), (0.80, 1.0, 0.72), 1.1, softness=25)
    turn = turned(240, 4, 16)
    place = pic.at(0.645, 0.43, 430)
    spot = grazer(pic, place, turn, 1.0, 1, 1.0)
    mark = spot((38, 12, 30))
    pic.dot(mark, 26, (0.5, 1.5, 1.2))
    pic.dot(mark, 9, (4, 9, 7))
    pic.lamp(mark + (0, 4, -18), (0.5, 1.0, 0.8), 2.5, 24)
    grazer(pic, pic.at(0.90, 0.20, 760), turned(238, 8, 4), 0.72, 5, 0.9)
    ship = pic.at(0.475, 0.685, 190)
    pic.model("player_vanguard", ship, turn=turned(262, 5, 24), scale=1.35, engines=0.9, flame_length=0.8)
    pic.lamp(ship + (4, 12, 4), MOSS, 1.3, 16)
    pic.cone(ship + (0, 2, 2), mark, 0.4, 6, (0.25, 0.9, 0.7), tail=0.5, sharp=2.5)
    for u, v, z, h, seed, share in ((0.30, 0.86, 520, 330, 4.0, 0.6), (0.86, 0.80, 350, 210, 7.0, 0.55), (0.60, 0.12, 800, 420, 9.0, 0.5)):
        fog(pic, u, v, z, h, seed, share, light=sun, look=SPORES)
    pic.rocks(60, stone, pic.box((-0.1, 1.1), (0.55, 1.05), (300, 1200)), (2, 32), 2.6, avoid=[(0.64, 0.44, 0.4), (0.47, 0.68, 0.14)])
    pic.dust(320, colour=(0.55, 1.0, 0.45), power=0.9, z=(10, 200))
    toxic = pic.planet("toxic", 0.15, 0.20, 0.32, unit((0.3, 0.55, -0.1)), np.array(MOSS) * 2.2, turn=70, spin=(-18, 20))
    pic.sky((-20, 8, 0), 1.0, layers=[toxic], stars=0.6)
    return dict(shade_left=0.25, bloom=0.42, haze=1300)


@picture("4-3", fov=38, seed=43)
def infection(pic):
    """Serum against the growth on Wren Station."""
    sun = unit((-0.5, 0.65, -0.25))
    stone = verdant(pic, sun, 2.4, 1.0, look=(120, 0, 0), lamps=[((0.9, 0.0, 0.4), (0.18, 0.30, 0.12), 45)])
    place = pic.at(0.70, 0.45, 240)
    turn = turned(228, -16, 8)
    pic.model("station_repair", place, turn=turn, strips=1.6)
    spots = surface_spots(pic, 0.44, 1.02, 0.12, 0.84, 17)
    for i, (p, n) in enumerate(spots):
        blister(pic, p, n, pic.rng.uniform(3.0, 8.0), i, 0.8)
        if i % 3 == 0:
            pic.lamp(p + n * 12, GREEN, 0.8, 9)
    ship = pic.at(0.415, 0.62, 58)
    goal = min(spots, key=lambda s: np.hypot(pic.shows(s[0])[0] - 0.60, pic.shows(s[0])[1] - 0.50))[0]
    pic.model("player_vanguard", ship, turn=aim(ship, goal, -28), engines=1.1)
    nose = ship + unit(goal - ship) * 7
    pic.cone(nose, goal, 0.3, 11, (0.22, 1.1, 1.3), tail=0.7, sharp=2.2)
    pic.cone(nose, goal, 0.15, 4, (0.8, 2.6, 2.8), tail=1.0, sharp=2.2)
    mist = sk.cloud((900, 700), 5.0, sun, (0.6, 1.3, 1.4), (0.45, 0.95, 1.0), (0.15, 0.4, 0.45), density=0.8, coverage=0.7, wisps=0.6)
    pic.sprite(mist, goal - unit(goal) * 14, 52, opacity=0.85)
    pic.lamp(goal - unit(goal) * 16, (0.3, 0.95, 1.0), 2.4, 18)
    pic.sparks(goal, 10, 70, (0.3, 1.0, 1.0), seed=3, power=0.6)
    for u, v, z, yaw, roll in ((0.30, 0.20, 180, 70, 10), (0.16, 0.34, 260, 74, -12), (0.92, 0.13, 210, 250, 8)):
        beast = pic.model("alien_minelayer", pic.at(u, v, z), (yaw, -6, roll), 1.5, strips=1.8)
        pic.dot(beast.point("muzzle_sac")[0], 14, np.array(GREEN) * 0.7)
        for k in range(3):
            mine(pic, beast.world((0, -2, -24 - 16 * k)), 1.4)
    pic.rocks(50, stone, pic.box((-0.1, 0.6), (0.5, 1.1), (160, 800)), (2, 26), 2.6, avoid=[(0.41, 0.62, 0.24)])
    fog(pic, 0.80, 0.86, 190, 120, 4.0, 0.5, light=sun, look=SPORES)
    fog(pic, 0.24, 0.72, 420, 300, 6.0, 0.6, light=sun, look=SPORES)
    pic.dust(220, colour=(0.5, 1.0, 0.35), power=0.8, z=(8, 120))
    pic.sky((-95, 0, 0), 1.1, stars=0.6)
    return dict(shade_left=0.3, bloom=0.4, haze=1500)


@picture("4-4", fov=62, seed=44)
def tunnel(pic):
    """Inside the giant: the valve ahead is about to shut."""
    pic.surround(0.0, flat=(0.004, 0.007, 0.004))
    path = [(6, -4, -40), (0, 0, 0), (5, 2, 60), (16, 3, 130), (34, -2, 210), (60, -18, 300), (96, -44, 420)]
    line, widths = gullet(pic, path, 36, glow=1.5)
    at = lambda z: np.array([np.interp(z, line[:, 2], line[:, i]) for i in range(3)])  # noqa: E731
    gate = at(168)
    valve(pic, gate, line[-1] - gate, 40, 0.40, 9, 3)
    # Light falls in through the other end.
    pic.lamp(at(228), (0.80, 1.0, 0.50), 3.2, 34, 10)
    pic.lamp(at(188), (0.90, 1.0, 0.55), 1.3, 26, 8)
    glare = at(270)
    pic.dot(glare, 90, (0.9, 1.3, 0.5), sharp=5)
    pic.dot(glare, 36, (9, 11, 5), sharp=4)
    for i in range(9):
        a = i * 0.7
        side = np.array((math.cos(a), math.sin(a), 0))
        pic.cone(gate + side * 9, at(66) + side * 27, 1.6, 7, (0.42, 0.58, 0.22), tail=1.6, sharp=3)
    for z, a, power in ((26, 2.5, 1.0), (62, 0.4, 0.8), (62, 3.6, 0.8), (104, 5.4, 0.9), (112, 2.2, 0.9)):
        spot = at(z) + np.array((math.cos(a), math.sin(a), 0)) * 25
        ball(pic, "knot", spot + unit(spot - at(z)) * 6, 5.2, heart_material("knot", power=7.0), rough=0.2)
        # Nearer than the wall, which would cut the glow.
        pic.dot(spot * 0.6, 9, np.array(AMBER) * 0.7 * power)
        pic.lamp(spot, (1.0, 0.45, 0.10), 1.7 * power, 14)
    for z, a in ((16, 5.2), (40, 1.4), (84, 4.4), (92, 1.0)):
        pic.lamp(at(z) + np.array((math.cos(a), math.sin(a), 0)) * 22, (0.25, 1.0, 0.32), 1.0, 14)
    ship = pic.at(0.555, 0.60, 33)
    pic.model("player_vanguard", ship, turn=aim(ship, gate, -24), engines=1.4, flame_length=0.8)
    pic.lamp(ship + (0, -3, -7), (0.35, 0.65, 1.0), 1.6, 9)
    pic.lamp(ship + (3, 9, 3), (0.7, 1.0, 0.45), 1.8, 9)
    for z, x, y in ((120, -9, 9), (134, 6, 12), (128, 15, -6)):
        drone = at(z) + (x, y, 0)
        pic.model("alien_drone", drone, turn=aim(drone, ship, 20), scale=1.75, strips=1.5)
    haze = sk.cloud((1200, 760), 5.0, (0.2, 0.2, 1), (0.7, 0.95, 0.4), (0.4, 0.55, 0.22), (0.05, 0.09, 0.03), density=0.6, coverage=0.6)
    pic.sprite(haze, at(140), 95, opacity=0.35)
    pic.dust(420, colour=(0.6, 1.0, 0.4), power=1.0, z=(6, 120), way=(0, 0, 1), length=1.5)
    return dict(shade_left=0.35, bloom=0.42, haze=420, haze_colour=(0.05, 0.09, 0.03), samples=90, bounces=4)


@picture("4-5", fov=44, seed=45)
def boss_mycelion(pic):
    """It opens its mouth."""
    sun = unit((0.35, 0.75, 0.50))
    stone = verdant(pic, sun, 4.0, 1.1, look=(20, 0, 0), lamps=[((-0.7, -0.1, -0.7), (0.26, 0.12, 0.17), 55), ((0.8, 0.2, -0.2), (0.20, 0.5, 0.14), 35)])
    pic.sun((-0.6, 0.45, -0.7), (0.75, 1.0, 0.6), 0.9, softness=20)
    place = pic.at(0.64, 0.47, 800)
    turn = turned(200, 6, 8)
    nodes, spot = mycelion(pic, place, turn, 1.0, glow=1.2)
    for p in nodes:
        pic.dot(p, 70, np.array(AMBER) * 0.9)
        pic.lamp(p + unit(-p) * 40, (1.0, 0.45, 0.10), 2.5, 46)
    pic.lamp(spot((0, 20, 90)), (1.0, 0.36, 0.09), 1.6, 80, 20)
    for u, v, z, h, seed, share in ((0.64, 0.78, 700, 420, 4.0, 0.65), (0.30, 0.55, 1200, 800, 6.0, 0.6), (0.92, 0.30, 1100, 700, 9.0, 0.55)):
        fog(pic, u, v, z, h, seed, share, light=sun, look=SPORES)
    ship = pic.at(0.415, 0.80, 150)
    pic.model("player_vanguard", ship, turn=aim(ship, spot((0, 0, 200)), 26), engines=1.5, flame_length=1.6)
    pic.lamp(ship + (4, 11, 4), MOSS, 1.6, 14)
    for i in range(16):
        mine(pic, pic.at(pic.rng.uniform(0.36, 0.98), pic.rng.uniform(0.55, 0.98), pic.rng.uniform(280, 620)), 2.6)
    pic.rocks(110, stone, pic.box((-0.1, 1.1), (0.2, 1.1), (300, 1800)), (3, 50), 2.6, avoid=[(0.635, 0.46, 0.52), (0.37, 0.7, 0.14)])
    pic.dust(260, colour=(0.5, 1.0, 0.35), power=0.8, z=(8, 160))
    toxic = pic.planet("toxic", 0.12, 0.14, 0.26, unit((0.7, 0.5, -0.1)), np.array(MOSS) * 2.0, turn=20, spin=(-18, 20))
    pic.sky((28, 8, 0), 1.15, layers=[toxic], stars=0.5)
    return dict(shade_left=0.3, bloom=0.42, haze=2600, haze_gain=1.0)


# --- chapter 5, Prism Expanse: a violet night full of glass ------------------------------------

DWARF = (0.88, 0.92, 1.0)
VIOLET = (0.42, 0.22, 1.0)
GOLD = (1.0, 0.62, 0.20)


def prism(pic, sun, strength=3.0, sky=1.0, look=(0, 0, 0), lamps=()):
    pic.sun(sun, DWARF, strength, softness=0.5)
    pic.surround(sky, look=look, flat=(0.010, 0.008, 0.022), lamps=[*lamps, ((0.5, 0.8, -0.6), (0.5, 0.42, 0.9), 18), ((-0.8, -0.1, -0.5), (0.35, 0.28, 0.75), 14)])
    return crystal_material("crystal", tint=(0.74, 0.58, 1.0), glow=(0.34, 0.15, 1.0), power=1.35)


def crystals(pic, count, stone, place, size, power=2.6, avoid=(), kinds=7):
    pic.rocks(count, stone, place, size, power, avoid=avoid, maker=lambda p, r: pic.crystal(p, r, stone, int(pic.rng.integers(kinds)), slender=1.15))


@picture("5-1", fov=52, seed=51)
def maze(pic):
    """The probe Lumen in the heart of the crystal."""
    sun = unit((0.25, 0.35, 0.9))
    stone = prism(pic, sun, 4.0, 1.0, look=(0, 0, 0))
    rng = pic.rng
    axis = lambda z: np.array((4 + z * 0.17, 2 - z * 0.02, z))  # noqa: E731
    prisms = []
    for _ in range(420):
        z = rng.uniform(10, 260)
        a = rng.uniform(0, 2 * math.pi)
        out = np.array((math.cos(a), math.sin(a) * 0.82, 0))
        wide = 24 + z * 0.10 + rng.uniform(0, 14)
        foot = axis(z) + out * wide * 1.35
        way = -out + rng.normal(size=3) * 0.42 + (0, 0, -0.25)
        prisms.append((foot, way, rng.uniform(0.35, 0.80) * wide, rng.uniform(1.0, 4.6) * (0.6 + z / 260)))
    for u, v, z, x, y, long, thick in ((-0.02, 0.30, 20, 0.9, 0.2, 13, 2.0), (-0.05, 0.62, 17, 0.8, 0.45, 9, 1.7), (0.10, 1.08, 20, 0.35, 0.9, 9, 1.8), (0.30, 1.10, 24, -0.1, 0.9, 8, 1.6),
                                       (0.02, -0.08, 26, 0.6, -0.8, 15, 2.2), (0.32, -0.12, 34, 0.1, -1, 14, 2.4), (0.92, 1.12, 22, -0.5, 0.8, 10, 2.0), (1.08, 0.52, 26, -0.95, 0.0, 12, 2.3), (0.80, -0.12, 30, -0.3, -1, 13, 2.1)):  # fmt: skip
        prisms.append((pic.at(u, v, z), (x, y, 0.35), long, thick))
    pic.shards(prisms, crystal_material("cave", tint=(0.70, 0.54, 1.0), glow=(0.33, 0.14, 1.0), power=1.15, scale=0.05), 1)
    for i in range(26):
        z = rng.uniform(30, 250)
        a = rng.uniform(0, 2 * math.pi)
        pic.crystal(axis(z) + np.array((math.cos(a), math.sin(a) * 0.82, 0)) * (34 + z * 0.12), rng.uniform(9, 18), stone, i % 7)
    lumen = pic.at(0.665, 0.45, 62)
    probe = pic.model("prop_probe", lumen, (214, 14, 22), 1.0, strips=1.6, engines=1.2, damage=0.3)
    top = probe.point("beacon_top")[0]
    pic.dot(top, 6, (0.5, 1.8, 2.4))
    pic.dot(top, 1.2, (8, 14, 16))
    pic.lamp(lumen + (-4, 7, -10), (0.35, 0.85, 1.0), 2.6, 13)
    pic.lamp(lumen + (6, 4, 12), (0.75, 0.55, 1.0), 2.0, 20)
    ship = pic.at(0.435, 0.665, 30)
    pic.model("player_vanguard", ship, turn=aim(ship, lumen + (-3, -3, 6), -26), engines=0.9, flame_length=0.7)
    pic.lamp(ship + (4, 7, 3), (0.8, 0.75, 1.0), 1.6, 8)
    for k in np.linspace(0.16, 0.86, 6):
        spot = ship + (lumen - ship) * k + (0, 4.2 * math.sin(k * 3.1), 0)
        pic.dot(spot, 0.75 + 0.3 * k, (0.4, 1.7, 2.2))
        pic.dot(spot, 0.2 + 0.08 * k, (7, 14, 16))
    glare = axis(330)
    pic.dot(glare, 150, (0.9, 0.75, 1.9), sharp=4.5)
    pic.dot(glare, 46, (6, 5.6, 8), sharp=4)
    pic.lamp(axis(240), (0.75, 0.65, 1.0), 4.0, 70, 20)
    pic.dust(260, z=(8, 90), size=(0.003, 0.010), colour=(0.8, 0.7, 1.0), power=1.2)
    pic.sky((20, 16, 0), 1.4)
    return dict(shade_left=0.35, bloom=0.42, haze=330, haze_colour=(0.085, 0.055, 0.20), focus=58, blur=0.002, bounces=6, samples=120)


@picture("5-2", fov=36, seed=52)
def duel(pic):
    """Over the shoulder of Vesper. The line has already found somebody."""
    sun = unit((0.45, 0.55, 0.65))
    stone = prism(pic, sun, 3.4, 1.0, look=(80, 0, 0), lamps=[((-0.2, 0.5, -1), (0.30, 0.26, 0.45), 45)])
    far = pic.at(0.335, 0.47, 300)
    gun = pic.at(0.655, 0.50, 30)
    vesper = pic.model("alien_lancer", gun, turn=aim(gun + (0, 1.0, 9), far, -16), scale=1.12, strips=1.8, engines=1.5, flames=0.4)
    lens = vesper.point("muzzle_lens")[0]
    pic.beam(lens, far, 0.13, DANGER, 0.9, core=0.35)
    pic.dot(lens, 2.4, (1.6, 0.25, 0.5))
    pic.dot(lens, 0.75, (14, 6, 9))
    pic.lamp(lens + (0.5, 1.2, -1.5), (1.0, 0.35, 0.6), 2.0, 4)
    pic.lamp(gun + (5, 7, 2), (0.62, 0.50, 1.0), 2.2, 9)
    pic.model("player_vanguard", far + (9, 3, 6), (58, 10, -50), scale=1.5, engines=1.5, flame_length=1.6)
    pic.lamp(far + (9, 16, -10), DWARF, 2.0, 18)
    echo = pic.at(0.265, 0.485, 420)
    pic.model("prism_echo", echo, (150, 10, 0), 0.75, engines=1.7, strips=1.5, flames=0)
    pic.dot(echo, 80, (0.35, 0.42, 0.6))
    crystals(pic, 46, stone, pic.box((-0.05, 1.1), (0.0, 1.05), (150, 900)), (6, 60), 2.0, avoid=[(0.655, 0.5, 0.30), (0.32, 0.47, 0.14), (0.45, 0.47, 0.05)])
    pic.crystal(pic.at(1.0, 0.98, 34), 8.5, stone, 2)
    pic.crystal(pic.at(0.02, 0.98, 60), 13, stone, 4)
    pic.dust(160, z=(8, 70), size=(0.003, 0.008), colour=(0.8, 0.7, 1.0))
    world = pic.planet("crystal", 0.80, 0.16, 0.27, unit((0.2, 0.7, -0.35)), np.array(DWARF) * 2.0, turn=40, spin=(30, -24), rings=dict(inner=1.55, outer=2.05, color=(0.26, 0.22, 0.36), tint=(0.41, 0.40, 0.48), opacity=0.6))
    pic.sky((-116, -6, 0), 1.0, layers=[world])
    return dict(shade_left=0.25, bloom=0.42, focus=32, blur=0.0035)


@picture("5-3", fov=42, seed=53)
def path_of_light(pic):
    """From the lighthouse over two mirrors to the wall."""
    sun = unit((-0.5, 0.6, 0.55))
    stone = prism(pic, sun, 2.4, 0.9, look=(180, 0, 0), lamps=[((-0.2, 0.4, -1), (0.16, 0.14, 0.26), 50)])
    lamp = pic.at(0.765, 0.60, 250)
    first, second, wall = pic.at(0.425, 0.44, 300), pic.at(0.70, 0.155, 470), pic.at(0.375, 0.085, 760)
    turn = aim(lamp, first, 6)
    house = pic.model("station_lighthouse", lamp, turn=turn, strips=2.0, engines=2.2, flames=0)
    lens = house.point("lens")[0]
    line = (lens, first, second, wall)
    for p, q, wide in zip(line, line[1:], (4.2, 4.6, 6.0)):
        pic.beam(p, q, wide, GOLD, 0.8, core=0.4)
    for p, n, size in ((first, unit(unit(lens - first) + unit(second - first)), 1.35), (second, unit(unit(first - second) + unit(wall - second)), 1.5)):
        pic.model("prism_mirror", p, turn=aim((0, 0, 0), n), scale=size, strips=1.6, engines=2.0, flames=0)
        pic.dot(p + n * 5, 44, np.array(GOLD) * 0.9)
        pic.dot(p + n * 5, 13, (12, 9, 5))
        pic.lamp(p + n * 30, GOLD, 2.6, 34)
    pic.dot(lens, 46, np.array(GOLD) * 1.2)
    pic.dot(lens, 15, (14, 11, 6))
    pic.lamp(lens + turn[:, 2] * 24, GOLD, 3.0, 40)
    pic.lamp(house.world((-30, 60, -50)), DWARF, 0.7, 80)
    pic.model("prism_wall", wall, turn=aim(wall, second), scale=0.8, engines=1.4, strips=1.4, flames=0)
    pic.dot(wall - unit(wall) * 20, 95, np.array(GOLD) * 1.1)
    ship = pic.at(0.49, 0.675, 105)
    pic.model("player_vanguard", ship, turn=aim(ship, first + (14, 20, 0), -36), engines=1.3)
    pic.lamp(ship + (6, 12, 4), GOLD, 1.1, 14)
    pic.volley(ship + (0, 2, 7), first + (26, -20, -6), 4, PULSE, 10, 0.25, (0.08, 0.92), 1)
    crystals(pic, 38, stone, pic.box((-0.05, 1.1), (0.0, 1.05), (260, 1500)), (8, 90), 1.8, avoid=[(0.76, 0.58, 0.34), (0.42, 0.44, 0.13), (0.70, 0.155, 0.12), (0.375, 0.085, 0.14), (0.60, 0.52, 0.10), (0.56, 0.30, 0.10), (0.49, 0.67, 0.12)])
    pic.crystal(pic.at(0.0, 0.92, 75), 17, stone, 1)
    pic.crystal(pic.at(1.03, 0.10, 170), 34, stone, 5)
    pic.dust(180, z=(10, 120), size=(0.003, 0.009), colour=(0.9, 0.75, 0.8))
    pic.sky((-132, -8, 0), 1.0)
    return dict(shade_left=0.25, bloom=0.42)


@picture("5-4", fov=40, seed=54)
def ambush(pic):
    """The amber crystal goes off beside the second hauler."""
    sun = unit((0.55, 0.5, 0.45))
    stone = prism(pic, sun, 3.2, 1.0, look=(260, 0, 0), lamps=[((-0.6, 0.3, -0.7), (0.32, 0.22, 0.42), 45)])
    way = turned(244, -7, 0)
    head = pic.at(0.585, 0.56, 165)
    for i in range(4):
        p = head - way[:, 2] * i * 122 + (0, 4 * math.sin(i * 2), 0)
        hurt = {"pod_1": 0.9} if i == 1 else {}
        pic.model("alien_hauler", p, turn=turned(244 + 3 * (i % 2), -7, 10 - 6 * i), strips=1.7, engines=1.5, part_damage=hurt, hide=("pod_3",) if i == 1 else ())
        pic.lamp(p + (0, 26, -12), (1.0, 0.25, 0.75), 1.1, 24)
    bang = head - way[:, 2] * 104 + (-10, 34, -22)
    pic.explosion(bang, 25, seed=4, age=0.24, light=sun, sparks=120, reach=70, warm=(1.0, 0.32, 0.03), hot=(1.0, 0.78, 0.40))
    amber = crystal_material("amber", (0.4, 0.2, 0.02), (1.0, 0.62, 0.12), (1.0, 0.30, 0.02), power=2.6, scale=0.15)
    rng = pic.rng
    pic.shards([(bang + (d := unit(rng.normal(size=3))) * rng.uniform(22, 64), d + rng.normal(size=3) * 0.3, rng.uniform(4, 13), rng.uniform(0.9, 2.4)) for _ in range(60)], amber, 2)
    rest = pic.at(0.92, 0.80, 175)
    pic.model("prism_resonant", rest, (30, 20, 10), 1.0, engines=2.0, strips=2.0, flames=0)
    pic.dot(rest, 44, np.array(AMBER) * 0.8)
    pic.crystal(pic.at(0.17, 0.90, 44), 10, stone, 3, turn=turned(30, 40, 12))
    pic.crystal(pic.at(0.02, 0.52, 58), 12, stone, 6)
    pic.crystal(pic.at(0.42, 1.13, 40), 7, stone, 0)
    ship = pic.at(0.325, 0.70, 46)
    pic.model("player_vanguard", ship, turn=aim(ship, bang + (0, -20, 0), -24), engines=0.8, flame_length=0.5)
    pic.lamp(ship + (5, 7, 4), (1.0, 0.65, 0.35), 1.5, 9)
    pic.volley(ship + (4, 2, 6), bang, 3, PULSE, 8, 0.2, (0.12, 0.7), 1)
    crystals(pic, 40, stone, pic.box((-0.05, 1.1), (0.0, 1.05), (300, 1500)), (8, 90), 1.8, avoid=[(0.60, 0.52, 0.30), (0.80, 0.36, 0.22), (0.92, 0.8, 0.16), (0.34, 0.6, 0.12)])
    pic.dust(180, z=(10, 120), size=(0.003, 0.009), colour=(0.9, 0.7, 0.9))
    star = pic.star("whiteDwarf", 0.90, 0.10, 0.014, DWARF, corona=11)
    pic.sky((24, 14, 0), 1.0, layers=[star])
    return dict(shade_left=0.3, bloom=0.42, streak=0.10)


@picture("5-5", fov=40, seed=55)
def prism_warden(pic):
    """The shell opens, and light goes from mirror to mirror."""
    sun = unit((-0.45, 0.55, 0.70))
    stone = prism(pic, sun, 4.0, 1.0, look=(10, 0, 0), lamps=[((0.3, 0.1, -1), (0.12, 0.09, 0.22), 60)])
    place = pic.at(0.64, 0.47, 460)
    turn = turned(196, 9, 7)
    open_ = pose(1.15)
    warden = pic.model("boss_prism_warden", place, turn=turn, strips=2.0, engines=1.5, part_strips={"core": 2.6}, part_damage={"door_2": 0.0}, poses={"door_*": open_}, flames=0)
    heart = warden.point("light_core")[0]
    pic.lamp(heart + unit(-place) * 46, GOLD, 7.0, 60)
    pic.dot(heart - unit(place) * 55, 66, np.array(GOLD) * 0.7)
    guns = [warden.point(f"muzzle_prism_{i}")[0] for i in range(1, 5)]
    mirrors = [pic.at(0.43, 0.20, 380), pic.at(0.90, 0.24, 400), pic.at(0.86, 0.83, 330), pic.at(0.50, 0.12, 640)]
    ship = pic.at(0.375, 0.715, 96)
    aims = [ship + (3, -3, 0), heart, guns[2], heart]
    for i, (p, q) in enumerate(zip(mirrors, aims)):
        n = unit(unit(guns[i] - p) + unit(q - p))
        lit = i in (0, 1)
        pic.model("prism_warden_mirror", p, turn=aim((0, 0, 0), n), scale=1.0, strips=6 if lit else 1.5, engines=1.8, flames=0)
        if lit:
            pic.dot(p + n * 4, 30, (0.9, 0.55, 1.4))
    source = min(guns, key=lambda g: np.linalg.norm(g - mirrors[0]))
    pic.beam(source, mirrors[0], 1.5, DANGER, 0.9)
    pic.beam(mirrors[0], ship + (-10, -7, -40), 1.0, DANGER, 0.9)
    other = min(guns, key=lambda g: np.linalg.norm(g - mirrors[1]))
    pic.beam(other, mirrors[1], 1.8, VIOLET, 0.9)
    pic.beam(mirrors[1], pic.at(1.05, 0.62, 260), 1.6, VIOLET, 0.9)
    pic.model("player_vanguard", ship, turn=aim(ship, heart, -38), engines=1.5, flame_length=1.3)
    pic.lamp(ship + (5, 10, 3), (0.9, 0.75, 1.0), 1.7, 12)
    pic.volley(ship + (3, 2, 8), heart, 5, PULSE, 12, 0.28, (0.05, 0.8), 2)
    crystals(pic, 70, stone, pic.box((-0.05, 1.1), (0.0, 1.1), (420, 1600)), (8, 90), 2.2, avoid=[(0.64, 0.47, 0.44), (0.375, 0.71, 0.12), (0.43, 0.2, 0.1), (0.9, 0.24, 0.1)])
    pic.crystal(pic.at(0.02, 1.0, 80), 20, stone, 5)
    pic.crystal(pic.at(1.02, 0.98, 90), 18, stone, 1)
    pic.dust(200, z=(10, 160), size=(0.003, 0.009), colour=(0.9, 0.75, 1.0))
    star = pic.star("whiteDwarf", 0.32, 0.10, 0.016, DWARF, corona=11)
    pic.sky((18, 16, 0), 1.3, layers=[star])
    return dict(shade_left=0.25, bloom=0.42, streak=0.10)
