"""Pictures of the missions of chapters 6 to 10 and of the endless mode. See `pictures.py`."""

import math

import bpy
import numpy as np
import shipkit as kit
import skykit as sk
from picturekit import (
    DANGER,
    PLASMA,
    PULSE,
    V,
    about,
    aim,
    curve,
    fog,
    glow_material,
    make_mesh,
    picture,
    pose,
    rock_material,
    surface_spots,
    Tree,
    turned,
    unit,
)

AMBER = (1.0, 0.50, 0.12)

# --- chapter 6, Iron Graveyard: rust and torn plates under a star that blinks -------------------

PULSAR = (0.70, 0.88, 1.0)
RUST = dict(albedo=(0.20, 0.13, 0.085), light_color=(0.75, 0.62, 0.52), ambient=(0.10, 0.065, 0.045))


def graveyard(pic, sun, strength=2.6, sky=1.3, look=(0, 0, 0), lamps=()):
    pic.sun(sun, PULSAR, strength)
    pic.surround(sky, look=look, flat=(0.010, 0.009, 0.008), lamps=lamps)


def wrecks(pic, count, place, size=(0.8, 4.0), power=2.6, avoid=()):
    """Torn pieces of the old fleet: heaps, dead fighters and plates."""

    def make(p, r):
        k = pic.rng.random()
        heading = tuple(pic.rng.uniform(0, 360, 3))
        if k < 0.35:
            pic.model("prop_scrap_heap", p, heading, r / 17, strips=0, flames=0, damage=0.55, embers=0.2)
        elif k < 0.55:
            pic.model("alien_husk", p, heading, r / 9, strips=0, flames=0, damage=0.6, embers=0.2, hide=("soul",))
        else:
            pic.kit("plate", _torn_plate(pic.rng), "revenant", p, turned(*heading), r / 10, strips=0, damage=pic.rng.uniform(0.35, 0.62), embers=0.4)

    pic.rocks(count, None, place, size, power, avoid=avoid, maker=make)


def _torn_plate(rng):
    """A piece of a large ship, twenty metres across: plates on frames, bent beams, a pipe."""
    geo = kit.Geo()
    wide, long = rng.uniform(9, 17), rng.uniform(10, 20)
    for x in np.arange(-wide / 2, wide / 2, 4.2):
        for z in np.arange(-long / 2, long / 2, 4.6):
            if rng.random() < 0.78:
                m = kit.move(x + rng.uniform(-0.1, 0.1), rng.uniform(-0.12, 0.12) + 0.012 * x * x, z) @ kit.rotate("xyz"[rng.integers(3)], rng.uniform(-4, 4))
                kit.box(geo, (4.0, 0.42, 4.4), m, 0.06, (kit.PRIMARY, kit.PRIMARY, kit.SECONDARY, kit.ACCENT)[rng.integers(4)], tone=rng.random())
    for x in np.arange(-wide / 2, wide / 2 + 1, 4.2):
        kit.box(geo, (0.5, 1.5, long * rng.uniform(0.9, 1.35)), kit.move(x - 2.1, -0.9 + 0.012 * x * x, rng.uniform(-1, 1)), 0.05, kit.BARE)
    for z in np.arange(-long / 2, long / 2 + 1, 4.6):
        kit.box(geo, (wide * rng.uniform(0.9, 1.3), 0.9, 0.35), kit.move(rng.uniform(-1, 1), -0.7, z - 2.3), 0.05, kit.MACHINERY)
    kit.pipe(geo, [(-wide / 2, -1.6, -long / 2), (0, -1.9, 0), (wide / 2 + 2, -3.5, long / 3)], 0.35, 8, kit.HOT)
    return geo


@picture("6-1", fov=58, seed=61)
def concord(pic):
    """Along the spine of the mothership. Where the light falls in, the beam does too."""
    pic.surround(0.0, flat=(0.010, 0.010, 0.012))
    rng = pic.rng
    # Halls of eight sides, each a frame with plates between it and the next.
    wide, high, pitch = 27.0, 21.0, 22.0
    corner = [(wide, high * 0.42), (wide * 0.52, high), (-wide * 0.52, high), (-wide, high * 0.42), (-wide, -high * 0.42), (-wide * 0.52, -high), (wide * 0.52, -high), (wide, -high * 0.42)]
    spine = lambda z: np.array((z * 0.115 + 6, z * 0.012 - 2, z))  # noqa: E731
    gaps = {(1, 3), (2, 3), (3, 2), (4, 3), (5, 2), (6, 3), (7, 3), (2, 0), (5, 1), (8, 2), (9, 3), (4, 6), (7, 0), (10, 3), (11, 2)}
    for ring in range(17):
        z = ring * pitch - 12
        frame, hall = kit.Geo(), kit.Geo()
        for i, (x, y) in enumerate(corner):
            p, q = np.array((x, y, 0.0)), np.array((*corner[(i + 1) % 8], 0.0))
            long = np.linalg.norm(q - p)
            m = kit.look((p + q) / 2, q - p, (0, 0, 1))
            kit.box(frame, (2.6, 3.0, long + 1.6), m, 0.12, kit.SECONDARY)
            kit.box(frame, (0.5, 3.4, long), kit.move(0, 0, 0) @ m @ kit.move(1.5, 0, 0), 0.05, kit.BARE)
            kit.box(frame, (3.6, 3.6, 3.6), kit.look(p, q - p, (0, 0, 1)), 0.2, kit.MACHINERY)
            if i in (3, 7) and ring % 2:
                kit.box(frame, (0.4, 0.5, long * 0.5), m @ kit.move(-1.0, -1.7, 0), 0.02, kit.STRIP)
            if (ring, i) in gaps:
                for k in range(3):
                    if rng.random() < 0.6:
                        kit.box(hall, (long * 0.16, 0.5, rng.uniform(4, 11)), kit.look((p + q) / 2 + (0, 0, 4 + rng.uniform(0, 6)) + (q - p) * (k - 1) * 0.3, (0, 0.1, 1), np.cross(q - p, (0, 0, 1))), 0.05, kit.PRIMARY)
                continue
            inward = -unit((p + q) / 2)
            for a in range(3):
                for b in range(3):
                    if rng.random() < 0.93:
                        middle = p + (q - p) * (a + 0.5) / 3 + np.array((0, 0, (b + 0.5) * pitch / 3))
                        m = kit.look(middle + inward * rng.uniform(-0.2, 0.3), (rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03), 1), inward)
                        kit.box(hall, (long / 3 - 0.25, 0.7, pitch / 3 - 0.25), m, 0.08, (kit.PRIMARY, kit.PRIMARY, kit.SECONDARY, kit.MACHINERY, kit.ACCENT)[rng.integers(5)], tone=rng.random())
        for x, y, r in ((-wide * 0.8, high * 0.55, 0.9), (-wide * 0.7, high * 0.68, 0.5), (wide * 0.62, -high * 0.72, 1.1), (wide * 0.74, -high * 0.6, 0.45)):
            kit.pipe(hall, [(x, y, -1), (x + rng.uniform(-0.6, 0.6), y - rng.uniform(0, 1.2), pitch / 2), (x, y, pitch + 1)], r, 10, (kit.HOT, kit.BARE)[rng.integers(2)], smooth=1)
        pic.kit("frame", frame, "fleetMachine", spine(z), strips=0.9 if ring in (2, 3, 7) else 0.0, damage=0.36, embers=0.3)
        pic.kit("hall", hall, "revenant", spine(z), strips=0, damage=rng.uniform(0.38, 0.60), embers=0.9)
    # The beam of the star through the gaps on the left, and dust in it.
    beam = unit((-0.86, 0.42, 0.30))
    pic.sun(beam, PULSAR, 11.0, 0.4)
    for ring, i in sorted(gaps):
        if i in (2, 3, 4):
            p = spine(ring * pitch - 12) + np.array((*(np.array(corner[i]) + corner[(i + 1) % 8]) / 2, pitch * 0.55))
            pic.streak(p + beam * 4, p - beam * 58, 8.5, np.array(PULSAR) * 0.17, tail=0.6, sharp=2.2)
            pic.streak(p + beam * 4, p - beam * 50, 3.5, np.array(PULSAR) * 0.13, tail=0.8, sharp=2.2)
    for z, x, y, colour, power in ((58, 12, -12, (1.0, 0.42, 0.12), 1.5), (150, -8, 12, (1.0, 0.42, 0.12), 1.8), (240, 10, 6, (0.8, 0.85, 1.0), 2.0), (20, 18, 2, (0.45, 0.6, 1.0), 0.7), (100, 18, 10, (1.0, 0.5, 0.2), 1.0)):
        pic.lamp(spine(z) + (x, y, 0), colour, power, 22, 3)
    end = spine(17 * pitch + 30)
    pic.dot(end, 120, np.array((0.55, 0.42, 0.34)) * 1.1, sharp=5)
    for z, a, b, tilt in ((74, (-20, 18), (14, -20), 4), (128, (22, 17), (-6, -20), -8), (190, (-22, -6), (18, 16), 5)):
        beam_ = kit.Geo()
        p, q = np.array((*a, 0.0)), np.array((*b, float(tilt)))
        kit.box(beam_, (2.0, 2.6, np.linalg.norm(q - p)), kit.look((p + q) / 2, q - p, (0, 0, 1)), 0.1, kit.SECONDARY)
        pic.kit("fallen", beam_, "revenant", spine(z), damage=0.5, strips=0)
    log = spine(66) + (16.5, -11.5, 0)
    box = pic.model("prop_recorder", log, (230, 10, 5), 0.9, strips=2.0, flames=0)
    pic.dot(box.point("beacon_lamp")[0], 3.2, np.array(AMBER) * 1.6)
    ship = pic.at(0.535, 0.60, 42)
    pic.model("player_vanguard", ship, turn=aim(ship, spine(170) + (4, 4, 0), -16), engines=1.0, flame_length=0.6)
    pic.lamp(ship + (1, 9, 5), PULSAR, 1.2, 8)
    for z, x, y, yaw in ((36, 21, 8, 260), (88, -19, 9, 120), (96, 22, 2, 250), (112, 20, 9, 230)):
        pic.model("alien_leech", spine(z) + (x, y, 0), (yaw, 20, pic.rng.uniform(-60, 60)), 1.6, strips=1.6, engines=0.2, flames=0)
    pic.dust(380, z=(6, 110), size=(0.004, 0.012), colour=(0.8, 0.85, 1.0), power=0.7)
    pic.sky((-40, 14, 0), 1.6)
    return dict(shade_left=0.35, bloom=0.42, haze=420, haze_colour=(0.075, 0.058, 0.048), samples=130, exposure=1.1)


@picture("6-2", fov=38, seed=62)
def salvage(pic):
    """The box is on the cable, and the first Scavenger has seen it."""
    sun = unit((-0.55, 0.55, -0.25))
    graveyard(pic, sun, 3.0, 1.6, look=(0, 0, 0), lamps=[((0.8, 0.2, 0.4), (0.60, 0.26, 0.11), 35)])
    ship = pic.at(0.415, 0.40, 40)
    box = pic.at(0.625, 0.60, 32)
    hull = pic.model("player_vanguard", ship, turn=turned(262, 7, 34), engines=1.5, flame_length=0.7)
    tail = hull.world((0, -0.2, -6.4))
    load = pic.model("prop_black_box", box, turn=_hang(tail - box, 30), scale=0.92, strips=1.6, flames=0)
    eye = load.point("eye")[0]
    line = curve([tail, tail * 0.62 + eye * 0.38 + (0, -0.7, 0), tail * 0.3 + eye * 0.7 + (0, -0.5, 0), eye], 60)
    pic.ribbon(line, 0.05, (1.4, 5.5, 7.5), sharp=2)
    pic.ribbon(line, 0.34, (0.10, 0.55, 0.85), sharp=4)
    lamp = load.point("beacon_lamp")[0]
    pic.dot(lamp, 2.6, np.array(AMBER) * 1.6)
    pic.dot(lamp, 0.6, (12, 7, 2.5))
    pic.lamp(lamp - (0, 0, 1.2), AMBER, 1.8, 3)
    thief = pic.at(0.80, 0.40, 40)
    claws = {"claw_r": pose(0.70), "claw_l": pose(-0.70)}
    magpie = pic.model("alien_scavenger", thief, turn=aim(thief, box, 22), scale=1.0, strips=1.8, engines=1.4, poses=claws, flame_length=0.8)
    pic.lamp(magpie.world((0, -3, 5)), (0.9, 0.35, 1.0), 1.1, 5)
    for u, v, z in ((0.93, 0.20, 95), (0.99, 0.55, 120)):
        p = pic.at(u, v, z)
        pic.model("alien_scavenger", p, turn=aim(p, box, -20), scale=1.1, strips=1.8, engines=1.5, poses=claws)
    # What is left of the Meridian lies across the background.
    for i, (u, v, z, yaw, pitch, roll, size) in enumerate(((0.66, 0.30, 330, 72, 6, 24, 1.6), (0.92, 0.46, 420, 64, 12, 80, 2.1))):
        pic.model("alien_cruiser" if i else "ship_freighter", pic.at(u, v, z), (yaw, pitch, roll), size * (0.9 if i else 1.5), "revenant", strips=0, engines=0, flames=0, damage=0.58, embers=0.6)
    wrecks(pic, 60, pic.box((-0.1, 1.1), (-0.05, 1.1), (90, 700)), (2, 26), 2.4, avoid=[(0.415, 0.4, 0.2), (0.62, 0.6, 0.2), (0.80, 0.4, 0.2), (0.5, 0.5, 0.1)])
    fog(pic, 0.74, 0.60, 500, 420, 4.0, 0.6, light=sun, look=RUST)
    pic.dust(260, z=(8, 90), size=(0.003, 0.010), colour=(1.0, 0.85, 0.7), power=0.7)
    star = pic.star("neutron", 0.12, 0.10, 0.008, PULSAR, corona=18, beam_axis=(0.55, 0.8, 0.0))
    pic.sky((-10, 6, 0), 1.7, layers=[star])
    return dict(shade_left=0.25, bloom=0.42, haze=1300, streak=0.1, focus=36, blur=0.002)


def _hang(up, spin=0.0):
    """How something stands that hangs from a line: its up looks along `up`."""
    up = unit(up)
    right = unit(np.cross(up, (math.sin(spin), 0.1, math.cos(spin))))
    return np.stack([right, up, np.cross(right, up)], 1)


@picture("6-3", fov=40, seed=63)
def swarm(pic):
    """Hundreds of them sleep on a dead tanker. Nobody breathes."""
    sun = unit((0.35, 0.75, 0.55))
    graveyard(pic, sun, 1.7, 0.9, look=(120, 0, 0), lamps=[((-0.5, 0.4, -0.9), (0.055, 0.065, 0.10), 60)])
    place = pic.at(0.70, 0.42, 120)
    pic.model("ship_tanker", place, turn=turned(236, -14, 22), scale=1.15, livery="revenant", strips=0.0, engines=0.0, flames=0, damage=0.5, embers=0.0, part_damage={"engine_l": 0.8})
    for i, (p, n) in enumerate(surface_spots(pic, 0.36, 1.02, 0.02, 0.92, 95)):
        turn = turned(0, 0, 0)
        ahead = -n
        side = unit(np.cross(ahead, (0.3, 1, 0.1)))
        a = pic.rng.uniform(0, 6.28)
        up = np.cross(ahead, side) * math.cos(a) + side * math.sin(a)
        turn = np.stack([np.cross(up, ahead), up, ahead], 1)
        pic.model("alien_leech", p + n * 2.0, turn=turn, scale=pic.rng.uniform(1.0, 1.7), strips=0.35 + 0.5 * (i % 5 == 0), engines=0.0, flames=0)
        if i % 5 == 0:
            pic.dot(p + n * 3, 4.5, np.array((0.55, 0.10, 0.75)) * 0.35)
    # One of them hangs right in front of the eye.
    near = pic.at(0.84, 0.74, 25)
    pic.model("alien_leech", near, (236, 30, 24), 1.75, strips=0.8, engines=0.0, flames=0)
    pic.lamp(near + (-3.0, 5, -2.5), (0.55, 0.7, 1.0), 2.0, 6)
    pic.lamp(near + (4, 3, 4), (0.7, 0.45, 1.0), 1.6, 5)
    ship = pic.at(0.415, 0.665, 46)
    hull = pic.model("player_vanguard", ship, turn=turned(64, 6, -20), engines=0.22, strips=0.35, flames=0.12, flame_length=0.25)
    pic.lamp(ship + (3, 9, 6), (0.55, 0.68, 1.0), 1.1, 10)
    pic.dot(hull.world((0, 1.2, 3)), 1.6, (0.25, 0.5, 0.6))
    cell = pic.at(0.535, 0.60, 66)
    tank = pic.model("prop_fuel_cell", cell, (40, 20, 30), 0.9, strips=2.4, flames=0)
    pic.dot(tank.point("light_gauge")[0], 5, (0.2, 1.1, 1.5))
    pic.lamp(cell + (-2, 3, -6), (0.2, 0.85, 1.0), 1.0, 7)
    ember = pic.at(0.955, 0.13, 330)
    pic.model("prop_reactor", ember, (20, 20, 30), 1.5, strips=1.0, engines=0.12, flames=0, damage=0.4)
    pic.dot(ember, 60, np.array(AMBER) * 0.7)
    wrecks(pic, 40, pic.box((-0.1, 1.1), (-0.05, 1.1), (110, 700)), (2, 24), 2.4, avoid=[(0.68, 0.42, 0.4), (0.41, 0.66, 0.18), (0.88, 0.7, 0.14)])
    for _ in range(26):
        p = pic.at(pic.rng.uniform(0.3, 0.98), pic.rng.uniform(0.06, 0.9), pic.rng.uniform(62, 210))
        pic.model("alien_leech", p, tuple(pic.rng.uniform(0, 360, 3)), pic.rng.uniform(1.1, 1.8), strips=0.5, engines=0.05, flames=0)
    fog(pic, 0.56, 0.86, 150, 110, 5.0, 0.6, light=sun, look=dict(albedo=(0.10, 0.10, 0.13), light_color=(0.7, 0.75, 0.9), ambient=(0.05, 0.05, 0.08)))
    pic.dust(260, z=(5, 80), size=(0.003, 0.009), colour=(0.7, 0.75, 1.0), power=0.5)
    pic.sky((95, 6, 0), 0.9)
    return dict(shade_left=0.3, bloom=0.42, haze=700, exposure=1.25)


@picture("6-4", fov=42, seed=64)
def kestrel(pic):
    """At full boost through the turbine. The first lamps come on."""
    sun = unit((-0.6, 0.5, -0.35))
    graveyard(pic, sun, 3.0, 1.7, look=(200, 0, 0), lamps=[((0.8, 0.0, 0.5), (0.50, 0.23, 0.10), 38)])
    way = turned(218, 5, 6)
    hub = pic.at(0.63, 0.46, 185)
    pic.model("prop_turbine", hub, turn=way, scale=1.0, livery="fleetMachine", strips=1.9, flames=0, poses={"wheel": pose(roll=0.4)})
    for i in range(12):
        a = i / 12 * 2 * math.pi
        out = way @ np.array((math.cos(a), math.sin(a), 0.0))
        pic.dot(hub + out * 62, 9, (0.2, 1.0, 1.4))
    ship = hub + way[:, 2] * 112 + (6, 1, 0)
    pic.model("player_vanguard", ship, turn=turned(228, -9, 32), engines=1.8, flame_length=1.6, scale=1.2)
    pic.lamp(ship + (-3, 13, -6), PULSAR, 2.2, 12)
    back = ship - way[:, 2] * 7
    # The wake turns the wheel: dust that spins out behind the ship.
    for _ in range(520):
        t = pic.rng.random() ** 0.8
        turning = pic.rng.integers(5) / 5 * 2 * math.pi + pic.rng.normal() * 0.20
        reach = pic.rng.uniform(0.02, 0.07)
        path = []
        for q in np.linspace(t, t + reach, 7):
            a = turning + q * 4.4
            r = (3 + 48 * q**1.15) * (1 + 0.10 * math.sin(turning * 9))
            path.append(back - way[:, 2] * q * 126 + (way[:, 0] * math.cos(a) + way[:, 1] * math.sin(a)) * r)
        k = pic.rng.random()
        pic.ribbon(path, 0.16 + 0.5 * k * k + t * 0.4, np.array((0.36, 0.66, 1.0)) * (0.35 + 1.8 * k**3) * (1.15 - t), sharp=3, fade=np.sin(np.linspace(0, np.pi, 7)) + 0.02)
    pic.cone(back, back - way[:, 2] * 120, 3, 46, (0.10, 0.20, 0.34), tail=1.2, sharp=2.4)
    station = pic.at(0.90, 0.30, 560)
    pic.model("station_repair", station, (228, 10, 8), 1.05, "revenant", strips=0.0, damage=0.25, embers=0)
    pic.model("station_repair", station, (228, 10, 8), 1.055, "repair", strips=2.4, only=("nothing",))
    for i, (x, y, z) in enumerate(((0, 0, 40), (30, 20, 10), (-40, 10, -20), (10, 38, -40))):
        pic.dot(station + (x, y, z - 60), 22, np.array((1.0, 0.45, 0.1)) * (1.0 - 0.15 * i))
        pic.lamp(station + (x, y, z - 70), (1.0, 0.5, 0.15), 1.6, 34)
    for u, v, z in ((0.26, 0.28, 520), (0.36, 0.18, 640)):
        p = pic.at(u, v, z)
        sheet = pic.model("prop_collector", p, turn=aim(p, p + sun * 100, 10), scale=1.25, strips=1.5, flames=0)
        pic.dot(sheet.point("light_panel")[0], 46, (0.3, 0.6, 0.9))
    wrecks(pic, 46, pic.box((-0.1, 1.1), (-0.05, 1.1), (210, 900)), (3, 30), 2.4, avoid=[(0.62, 0.46, 0.44), (0.9, 0.3, 0.2), (0.3, 0.24, 0.14)])
    pic.kit("near plate", _torn_plate(pic.rng), "revenant", pic.at(0.04, 0.98, 34), turned(30, 50, 20), 0.62, damage=0.5, strips=0)
    fog(pic, 0.70, 0.86, 420, 330, 6.0, 0.6, light=sun, look=RUST)
    pic.dust(260, z=(8, 120), size=(0.003, 0.010), colour=(1.0, 0.85, 0.7), power=0.7)
    star = pic.star("neutron", 0.10, 0.12, 0.010, PULSAR, corona=18, beam_axis=(0.72, -0.62, 0.0))
    pic.sky((-6, 2, 0), 1.7, layers=[star])
    return dict(shade_left=0.25, bloom=0.42, haze=1500, streak=0.1)


@picture("6-5", fov=36, seed=65)
def revenant(pic):
    """Ronan Vale comes out of the wreck of his own fleet."""
    sun = unit((0.62, 0.52, 0.50))
    graveyard(pic, sun, 4.0, 1.4, look=(0, 0, 0), lamps=[((-0.6, 0.2, -0.8), (0.24, 0.23, 0.27), 50)])
    place = pic.at(0.635, 0.46, 41)
    turn = turned(214, -5, 17)
    ghost = pic.model("boss_revenant", place, turn=turn, strips=1.7, engines=1.5, part_strips={"wing_l": 2.8, "wing_r": 2.8, "soul": 2.4}, part_damage={"canopy": 0.42}, hide=("patch_*",), embers=0.5)
    soul = ghost.point("light_soul")[0]
    pic.lamp(soul + turn @ np.array((0, 1.5, 3.0)), (0.5, 0.25, 1.0), 2.6, 4)
    pic.dot(soul, 2.6, (0.35, 0.2, 1.0))
    for name in ("muzzle_l", "muzzle_r"):
        p, way, _ = ghost.point(name)
        pic.dot(p, 1.6, (0.35, 0.2, 1.0))
        pic.lamp(p + way * 1.5, (0.5, 0.25, 1.0), 1.4, 3)
    pic.lamp(place + (9, 10, 9), PULSAR, 3.0, 13)
    ship = pic.at(0.355, 0.745, 58)
    pic.model("player_vanguard", ship, turn=aim(ship, place + (0, 0, 12), -34), engines=1.4)
    pic.lamp(ship + (3, 9, -4), PULSAR, 1.7, 11)
    for u, v, z, seed in ((0.90, 0.24, 95, 1), (0.43, 0.20, 130, 2), (0.82, 0.86, 80, 3)):
        p = pic.at(u, v, z)
        pic.model("alien_husk", p, turn=aim(p, ship, 30 * seed), scale=1.2, strips=2.4, engines=1.2, damage=0.45, flame_length=0.8)
    pic.model("ship_freighter", pic.at(0.76, 0.40, 290), (62, 14, 50), 1.9, "revenant", strips=0, engines=0, flames=0, damage=0.62, embers=0.7)
    wrecks(pic, 70, pic.box((-0.1, 1.1), (-0.05, 1.1), (80, 620)), (2, 24), 2.4, avoid=[(0.635, 0.46, 0.44), (0.355, 0.74, 0.17), (0.9, 0.24, 0.12), (0.43, 0.2, 0.1)])
    pic.kit("near plate", _torn_plate(pic.rng), "revenant", pic.at(0.03, 0.10, 24), turned(200, 40, 70), 0.42, damage=0.5, strips=0)
    pic.kit("near plate", _torn_plate(pic.rng), "revenant", pic.at(1.02, 1.0, 26), turned(120, 20, 40), 0.40, damage=0.45, strips=0)
    fog(pic, 0.66, 0.66, 200, 190, 8.0, 0.65, light=sun, look=RUST)
    pic.sparks(place + (-6, -2, -3), 2.0, 40, (0.6, 0.4, 1.0), seed=5, power=0.7)
    pic.dust(300, z=(6, 90), size=(0.003, 0.010), colour=(1.0, 0.85, 0.7), power=0.8)
    star = pic.star("neutron", 0.80, 0.10, 0.012, PULSAR, corona=18, beam_axis=(-0.6, 0.75, 0.0))
    pic.sky((-22, 14, 0), 1.9, layers=[star])
    return dict(shade_left=0.25, bloom=0.42, haze=900, streak=0.12, focus=40, blur=0.003)


# --- chapter 7, Tempest Crown: over the storms of a gas giant ----------------------------------

DUSK = (1.0, 0.80, 0.66)
SPARK = (0.46, 0.50, 1.0)
STORM = dict(albedo=(0.30, 0.20, 0.27), light_color=(1.25, 0.80, 0.70), ambient=(0.17, 0.11, 0.16))
THUNDER = dict(albedo=(0.13, 0.11, 0.17), light_color=(0.9, 0.62, 0.62), ambient=(0.11, 0.09, 0.17))


def tempest(pic, sun, strength=2.8, sky=1.0, look=(0, 0, 0), lamps=()):
    pic.sun(sun, DUSK, strength)
    pic.surround(sky, look=look, flat=(0.012, 0.009, 0.014), lamps=lamps)
    return rock_material("storm", (0.15, 0.125, 0.14), (0.3, 0.2, 0.2))


def giant(pic, u, v, radius, sun, turn=0.0, spin=(-14, 22), strength=2.2):
    look = sk.spec(7)["planets"][0]
    return pic.planet("gasGiant", u, v, radius, sun, np.array(DUSK) * strength, palette=look["palette"], atmosphere=look["atmosphere"], turn=turn, spin=spin, offset=(4, 17, -9))


def flash_cloud(pic, u, v, z, height, seed, power=1.0, at=(0, 0, 0), light=(0.3, 0.8, 0.1), opacity=0.95, wide=1.7, spread=0.4):
    """A thunderhead with a flash inside it."""
    fog(pic, u, v, z, height, seed, opacity, wide, light, dict(THUNDER, density=1.5, coverage=0.72, wisps=0.15, glow=(at, tuple(np.array((0.75, 0.80, 2.2)) * power), spread)))


@picture("7-1", fov=46, seed=71)
def race(pic):
    """The storm front is one gate behind."""
    sun = unit((-0.35, 0.40, 0.85))
    stone = tempest(pic, sun, 4.2, 1.1, look=(0, 0, 0), lamps=[((0.6, 0.4, -0.7), (0.30, 0.26, 0.42), 45)])
    course = curve([pic.at(0.665, 0.50, 128), pic.at(0.50, 0.36, 330), pic.at(0.355, 0.42, 640), pic.at(0.40, 0.53, 1050), pic.at(0.50, 0.50, 1600)], 200)
    for i, k in enumerate((0, 50, 100, 150, 199)):
        ahead = unit(course[min(k + 6, 199)] - course[max(k - 6, 0)])
        pic.model("prop_storm_gate", course[k], turn=aim((0, 0, 0), ahead, 12 * i), scale=1.0 if i == 0 else 1.25, strips=2.6, flames=0, hide=("lamps_white",))
        pic.ring(course[k], (60 if i == 0 else 75), 4 + 2.5 * i, np.array((0.10, 0.42, 1.0)) * (0.55 + 0.2 * i), normal=ahead)
    ship = pic.at(0.555, 0.655, 47)
    pic.model("player_vanguard", ship, turn=aim(ship, course[8] + (0, -8, 0), -30), engines=1.6, flame_length=1.2)
    pic.lamp(ship + (6, 9, 3), (0.62, 0.64, 1.0), 2.0, 10)
    top = pic.at(0.80, -0.10, 190)
    first = course[0] + np.array((26, 54, 0))
    pic.bolt(top, first, 1.0, SPARK, 1.0, seed=8, branches=7, crook=0.13)
    pic.dot(first, 34, np.array(SPARK) * 1.6)
    pic.lamp(first + (0, 6, -14), (0.62, 0.66, 1.0), 6.0, 30)
    pic.sparks(first, 12, 60, (0.7, 0.75, 1.0), seed=3)
    pic.bolt(pic.at(0.98, 0.0, 420), pic.at(0.93, 0.44, 460), 1.5, SPARK, 0.8, seed=21, branches=5)
    flash_cloud(pic, 0.92, 0.10, 300, 260, 3.0, 1.0, (-0.3, -0.2, 0))
    flash_cloud(pic, 0.88, 0.70, 420, 330, 5.0, 0.55, (0.2, 0.3, 0))
    flash_cloud(pic, 0.66, -0.02, 520, 300, 8.0, 0.7, (0.1, -0.1, 0))
    pic.rocks(60, stone, pic.box((-0.1, 0.6), (-0.05, 1.05), (160, 900)), (2, 24), 2.6, avoid=[(0.5, 0.36, 0.14), (0.38, 0.45, 0.18), (0.55, 0.66, 0.2)])
    pic.dust(420, z=(6, 80), size=(0.004, 0.014), way=(0.35, -0.12, 1), length=5, colour=(0.85, 0.80, 1.0), power=0.8)
    star = pic.star("yellow", 0.175, 0.17, 0.045, DUSK, corona=5)
    pic.sky((-46, 6, 0), 0.9, layers=[star, giant(pic, 0.36, 1.42, 0.74, unit((-0.6, 0.6, 0.35)), 40)], stars=0.5)
    return dict(shade_left=0.25, bloom=0.42, haze=1500, streak=0.08)


@picture("7-2", fov=38, seed=72)
def collectors(pic):
    """Two hundred tonnes of gas in the tank, and a cloud that wants it."""
    sun = unit((-0.70, 0.45, -0.20))
    tempest(pic, sun, 3.0, 1.0, look=(40, 0, 0), lamps=[((0.8, 0.5, 0.3), (0.34, 0.32, 0.62), 40)])
    place = pic.at(0.665, 0.51, 215)
    turn = turned(214, 6, -4)
    tower = pic.model("gas_collector", place, turn=turn, strips=1.9, flames=0)
    for name in ("beacon_top", "beacon_scoop_l", "beacon_scoop_r"):
        pic.dot(tower.point(name)[0], 7, (2.4, 1.3, 0.3))
    pic.lamp(tower.point("light_tank")[0] + (0, 0, -40), (0.2, 1.0, 0.8), 0.6, 34)
    for u, v, z, yaw in ((0.90, 0.60, 620, 205), (0.46, 0.55, 900, 220)):
        pic.model("gas_collector", pic.at(u, v, z), (yaw, 4, 3), 1.15, strips=2.2, flames=0)
    top = tower.world((0, 76, 0))
    cloud = pic.at(0.60, 0.02, 205)
    pic.bolt(cloud, top, 0.9, SPARK, 1.0, seed=5, branches=8, crook=0.15)
    pic.dot(top, 30, np.array(SPARK) * 1.5)
    pic.lamp(top + (0, 4, -12), (0.62, 0.66, 1.0), 6.0, 28)
    pic.sparks(top, 9, 70, (0.7, 0.75, 1.0), seed=2)
    flash_cloud(pic, 0.62, -0.02, 235, 120, 2.0, 1.4, (-0.05, -0.25, 0), wide=2.3)
    flash_cloud(pic, 0.96, 0.10, 330, 210, 4.0, 0.6, (-0.3, 0, 0))
    for i, (u, v, z, yaw) in enumerate(((0.375, 0.20, 105, 82), (0.27, 0.30, 150, 78))):
        p = pic.at(u, v, z)
        caller = pic.model("alien_stormcaller", p, (yaw, -10, -22 + 20 * i), 1.35, strips=2.2, engines=1.3)
        coil = caller.point("muzzle_coil")[0]
        pic.bolt(coil, pic.at(0.52 - 0.05 * i, 0.02, 200), 0.35, (0.55, 0.42, 1.0), 0.8, seed=30 + i, branches=4, depth=6)
        pic.dot(coil, 9, np.array(SPARK) * 1.3)
        pic.lamp(coil, SPARK, 1.5, 7)
    ship = pic.at(0.435, 0.70, 48)
    pic.model("player_vanguard", ship, turn=aim(ship, pic.at(0.375, 0.20, 105), 26), engines=1.4)
    pic.lamp(ship + (3, 8, 4), DUSK, 1.0, 10)
    for u, v, z, h, seed in ((0.60, 0.93, 260, 130, 7.0), (0.90, 0.86, 190, 110, 9.0), (0.22, 0.92, 330, 210, 12.0)):
        fog(pic, u, v, z, h, seed, 0.85, 2.0, sun, STORM)
    pic.dust(260, z=(8, 90), size=(0.003, 0.010), colour=(0.9, 0.8, 1.0), power=0.7)
    pic.sky((-10, -4, 0), 0.9, layers=[giant(pic, 0.62, 1.34, 0.70, unit((-0.7, 0.55, 0.1)), 130)], stars=0.5)
    return dict(shade_left=0.3, bloom=0.42, haze=1400)


@picture("7-3", fov=40, seed=73)
def stormcallers(pic):
    """A pair is only strong together, and somebody just flew between them."""
    sun = unit((0.6, 0.55, 0.40))
    tempest(pic, sun, 3.0, 1.0, look=(150, 0, 0), lamps=[((-0.5, 0.3, -0.9), (0.30, 0.24, 0.40), 50)])
    near, far = pic.at(0.775, 0.655, 33), pic.at(0.415, 0.165, 84)
    one = pic.model("alien_stormcaller", near, (292, 8, 24), 1.05, strips=2.4, engines=1.4, flame_length=0.7)
    two = pic.model("alien_stormcaller", far, (120, -4, -20), 1.3, strips=2.6, engines=1.4)
    a, b = one.point("muzzle_coil")[0], two.point("muzzle_coil")[0]
    for i in range(3):
        pic.bolt(a, b, 0.13 + 0.05 * i, SPARK, 0.95 - 0.2 * i, seed=40 + i, branches=4 + i, crook=0.12 + 0.03 * i)
    for p, size in ((a, 5.0), (b, 13)):
        pic.dot(p, size, np.array(SPARK) * 1.8)
        pic.dot(p, size * 0.3, (11, 12, 17))
    pic.lamp(a + (-0.5, 1.2, -1.2), (0.62, 0.66, 1.0), 4.0, 5)
    pic.lamp(b, (0.62, 0.66, 1.0), 4.0, 10)
    ship = pic.at(0.385, 0.565, 46)
    pic.model("player_vanguard", ship, (252, 10, 48), engines=1.7, flame_length=1.3)
    pic.lamp(ship + (2, 6, 3), (0.66, 0.70, 1.0), 2.6, 8)
    pic.lamp(ship + (-6, -4, -6), DUSK, 0.6, 9)
    for u, v, z, yaw in ((0.88, 0.18, 150, 250), (0.95, 0.26, 190, 245)):
        pic.model("alien_stormcaller", pic.at(u, v, z), (yaw, 0, 15), 1.5, strips=2.6, engines=1.4)
    flash_cloud(pic, 0.52, 0.30, 240, 190, 6.0, 0.9, (0.0, 0.1, 0), spread=0.6)
    flash_cloud(pic, 0.93, 0.80, 260, 200, 3.0, 0.7, (-0.3, 0.2, 0))
    fog(pic, 0.16, 0.76, 190, 160, 14.0, 0.8, 1.8, sun, STORM)
    pic.dust(300, z=(6, 80), size=(0.004, 0.012), way=(-0.5, 0.1, 0.5), length=2, colour=(0.8, 0.8, 1.0), power=0.8)
    pic.sky((52, 24, 0), 0.95, stars=0.6)
    return dict(shade_left=0.3, bloom=0.42, haze=1100, focus=36, blur=0.002)


@picture("7-4", fov=46, seed=74)
def rods(pic):
    """The collar opens for as long as the coil still glows."""
    sun = unit((-0.6, 0.30, 0.65))
    stone = tempest(pic, sun, 3.6, 0.95, look=(220, 0, 0), lamps=[((0.6, 0.3, -0.7), (0.24, 0.20, 0.32), 50)])
    place = pic.at(0.665, 0.50, 212)
    turn = turned(24, 33, -9)

    def open_(pivot):
        axis = unit((pivot[2], 0, -pivot[0]))
        return about(axis, 0.84)

    tower = pic.model("alien_lightning_rod", place, turn=turn, strips=2.0, engines=2.2, poses={"leaf_*": open_}, flames=0)
    coil, tip = tower.point("light_collar")[0], tower.point("muzzle_tip")[0]
    pic.lamp(coil + (0, 0, -34), (0.66, 0.72, 1.0), 9.0, 42)
    pic.dot(coil - unit(coil) * 30, 44, (0.6, 0.75, 1.9))
    others = [pic.at(0.945, 0.36, 560), pic.at(0.36, 0.30, 760), pic.at(0.52, 0.13, 1050)]
    for i, p in enumerate(others):
        far = pic.model("alien_lightning_rod", p, (30 * i, 28, 8 - 9 * i), 1.15, strips=2.2, engines=0.8, flames=0)
        pic.dot(far.point("light_collar")[0], 32, np.array(SPARK) * 0.8)
    pic.bolt(tip, others[0] + (0, 90, 0), 1.3, SPARK, 1.0, seed=6, branches=7)
    pic.bolt(tip, pic.at(0.60, -0.08, 260), 1.0, SPARK, 1.0, seed=17, branches=6)
    pic.bolt(others[1] + (0, 95, 0), others[2] + (0, 90, 0), 1.8, SPARK, 0.8, seed=12, branches=4)
    pic.dot(tip, 32, np.array(SPARK) * 2.0)
    ship = pic.at(0.425, 0.68, 52)
    hit = coil + (-14, -4, -26)
    pic.model("player_vanguard", ship, turn=aim(ship, hit, -34), engines=1.5)
    pic.lamp(ship + (7, 8, 5), (0.66, 0.72, 1.0), 1.8, 11)
    pic.volley(ship + (2, 1, 7), hit, 6, PULSE, 8, 0.18, (0.05, 0.93), 1)
    pic.explosion(hit, 6.5, seed=3, age=0.2, light=sun, sparks=60, spark_colour=(0.8, 0.8, 1.0))
    flash_cloud(pic, 0.62, -0.02, 520, 330, 4.0, 0.9, (0, -0.2, 0), wide=2.2)
    flash_cloud(pic, 0.95, 0.12, 700, 420, 9.0, 0.6, (-0.2, 0, 0))
    fog(pic, 0.60, 0.98, 330, 230, 6.0, 0.9, 2.2, sun, STORM)
    fog(pic, 0.20, 0.62, 620, 400, 11.0, 0.7, 1.8, sun, STORM)
    pic.rocks(40, stone, pic.box((-0.1, 1.1), (0.4, 1.05), (220, 1000)), (3, 28), 2.6, avoid=[(0.665, 0.5, 0.46), (0.42, 0.68, 0.18)])
    pic.dust(260, z=(8, 100), size=(0.003, 0.010), colour=(0.85, 0.8, 1.0), power=0.8)
    pic.sky((150, 6, 0), 0.95, stars=0.5)
    return dict(shade_left=0.3, bloom=0.42, haze=1500)


@picture("7-5", fov=40, seed=75)
def twins(pic):
    """Gale and Surge, and the arc between them."""
    sun = unit((0.12, 0.45, 0.88))
    tempest(pic, sun, 5.0, 0.9, look=(20, 0, 0), lamps=[((-0.7, 0.1, -0.7), (0.24, 0.18, 0.28), 55), ((0.9, 0.2, -0.3), (0.45, 0.30, 0.16), 30)])
    gale_at, surge_at = pic.at(0.715, 0.62, 165), pic.at(0.575, 0.245, 255)
    gale = pic.model("boss_tempest_gale", gale_at, turn=turned(221, 6, 20), strips=2.0, engines=1.5, part_strips={"horn": 3.0, "seams": 3.0, "coil": 3.0})
    surge = pic.model("boss_tempest_surge", surge_at, turn=turned(142, -7, -24), strips=2.2, engines=1.5, part_strips={"horn": 3.0, "coil": 3.0})
    a, b = gale.point("light_horn")[0], surge.point("light_horn")[0]
    for i in range(4):
        pic.bolt(a, b, 0.55 + 0.2 * i, ((1.0, 0.68, 0.24), (0.52, 0.42, 1.0))[i % 2], 1.0 - 0.18 * i, seed=60 + i, branches=6, crook=0.12 + 0.02 * i)
    for p, colour, back in ((a, (1.0, 0.66, 0.22), 14), (b, (0.46, 0.36, 1.0), 16)):
        pic.dot(p, 34, np.array(colour) * 1.5)
        pic.dot(p, 9, np.array(colour) * 8 + 5)
        pic.lamp(p + (0, 6, -back), colour, 6.0, 26)
    for twin, colour in ((gale, (1.0, 0.68, 0.24)), (surge, (0.5, 0.4, 1.0))):
        c = twin.point("light_coil")[0]
        pic.dot(c, 26, np.array(colour) * 1.1)
        pic.lamp(c + (0, 12, -10), colour, 3.0, 22)
    ship = pic.at(0.265, 0.43, 78)
    pic.model("player_vanguard", ship, turn=turned(78, -6, -48), engines=1.6, flame_length=1.4)
    pic.lamp(ship + (6, 8, 0), (0.75, 0.68, 1.0), 2.0, 12)
    flash_cloud(pic, 0.60, 0.42, 420, 360, 3.0, 1.0, (0.1, 0, 0), spread=0.6)
    flash_cloud(pic, 0.96, 0.10, 460, 330, 6.0, 0.6, (-0.3, 0, 0))
    fog(pic, 0.70, 1.0, 270, 190, 8.0, 0.9, 2.2, sun, STORM)
    fog(pic, 0.18, 0.88, 360, 260, 12.0, 0.8, 1.9, sun, STORM)
    pic.dust(280, z=(8, 110), size=(0.003, 0.011), colour=(0.9, 0.8, 1.0), power=0.8)
    star = pic.star("yellow", 0.34, 0.10, 0.04, DUSK, corona=5)
    pic.sky((-50, 10, 0), 0.95, layers=[star, giant(pic, 0.30, 1.46, 0.70, unit((-0.4, 0.6, 0.4)), 200)], stars=0.5)
    return dict(shade_left=0.25, bloom=0.42, haze=1300, streak=0.08)


# --- chapter 8, Binary Rift: two suns, two colours, and a crack between them --------------------

WARM = (1.0, 0.52, 0.20)
COOL = (0.36, 0.68, 1.0)
TEAL = (0.08, 0.86, 0.78)
RIFT = (0.36, 0.55, 1.0)
THREAD = (0.84, 0.50, 1.0)
DEEP = dict(albedo=(0.10, 0.24, 0.27), light_color=(1.1, 0.85, 0.65), ambient=(0.04, 0.13, 0.15))


def binary(pic, warm, cool, strength=2.6, sky=1.1, look=(0, 0, 0), lamps=()):
    """The orange sun and the blue one, each from its own side."""
    pic.sun(warm, WARM, strength, 1.0)
    pic.sun(cool, COOL, strength * 0.75, 0.5)
    pic.surround(sky, look=look, flat=(0.006, 0.012, 0.014), lamps=lamps)
    return rock_material("rift", (0.13, 0.13, 0.135), (0.06, 0.16, 0.18))


def suns(pic, warm=None, cool=None):
    out = []
    if warm:
        out.append(pic.star("binary", *warm, WARM, corona=3.8))
    if cool:
        out.append(pic.star("binary", *cool, COOL, corona=4.5, time=9.0, gain=1.4))
    return out


def portal(pic, place, ahead, radius, seed=1, open_=1.0, glow=(1.0, 0.62, 0.24), far=(0.10, 0.45, 0.50), roll=0.0, tint=(0.02, 0.10, 0.12)):
    """A gate of the old road: the ring of the game and another sky in its mouth."""
    turn = aim((0, 0, 0), ahead, roll)
    pic.model("prop_portal", place, turn=turn, scale=radius, strips=1.6 * open_ + 0.2, engines=1.8 * open_ + 0.1, flames=0, poses={"rotor": pose(roll=0.4)})
    if open_ <= 0:
        return turn
    mouth = sk.vortex(768 if pic.quality == "final" else 384, seed, glow, tint, far)
    _disc(pic, mouth, place, turn, radius * 1.0, open_)
    pic.lamp(place + turn[:, 2] * radius * 0.35, glow, 1.6 * open_, radius * 0.8, radius * 0.3)
    pic.lamp(place - turn[:, 2] * radius * 0.35, glow, 1.6 * open_, radius * 0.8, radius * 0.3)
    return turn


def _disc(pic, array, place, turn, radius, power=1.0):
    """A painted round picture that lies in the plane of a ring instead of facing the eye."""
    t = Tree("mouth")
    texture = t.image(pic.picture_of(array), t.node("ShaderNodeUVMap", uv_map="uv"), None, extension="CLIP")
    lit = t.node("ShaderNodeEmission", inputs={"Color": V(t, texture.outputs[0]), "Strength": power})
    hole = 1.0 - V(t, texture.outputs[1])
    t.put(t.output.inputs[0], t.node("ShaderNodeAddShader", inputs={0: lit, 1: t.node("ShaderNodeBsdfTransparent", inputs={0: t.join(hole, hole, hole)})}))
    t.material.cycles.emission_sampling = "NONE"
    corners = [np.asarray(place) + (turn[:, 0] * x + turn[:, 1] * y) * radius for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    mesh = make_mesh("mouth", np.array(corners), [[0, 1, 2, 3]], t.material, smooth=False)
    mesh.uv_layers.new(name="uv").data.foreach_set("uv", np.array([0, 0, 1, 0, 1, 1, 0, 1], np.float32))
    obj = pic.link(bpy.data.objects.new("mouth", mesh))
    obj.visible_shadow = False


@picture("8-1", fov=48, seed=81)
def chain(pic):
    """Out of one gate and on to the next, while the last one falls in."""
    warm, cool = unit((0.62, 0.35, 0.50)), unit((-0.60, 0.50, 0.40))
    stone = binary(pic, warm, cool, 3.2, look=(20, 0, 0), lamps=[((0, 0.3, -1), (0.12, 0.20, 0.24), 55)])
    near = pic.at(0.675, 0.47, 92)
    turn = portal(pic, near, (0.50, 0.10, -0.86), 33, 3, 1.0, roll=20)
    ship = pic.at(0.565, 0.60, 50)
    pic.model("player_vanguard", ship, turn=turned(218, -12, 38), engines=1.8, flame_length=1.1)
    pic.lamp(ship + (4, 10, 6), WARM, 2.2, 11)
    pic.lamp(ship + (-9, 4, -8), COOL, 1.1, 12)
    for _ in range(46):
        a = pic.rng.uniform(0, 2 * math.pi)
        r = pic.rng.uniform(8, 30)
        p = near + (turn[:, 0] * math.cos(a) + turn[:, 1] * math.sin(a)) * r
        pic.streak(p + turn[:, 2] * pic.rng.uniform(8, 44), p, pic.rng.uniform(0.10, 0.34), np.array((0.4, 1.0, 1.05)) * pic.rng.uniform(0.3, 1.6), tail=0.7)
    for u, v, z, ahead, radius, seed, power in ((0.425, 0.30, 290, (-0.55, 0.0, 0.83), 42, 5, 1.0), (0.545, 0.165, 520, (0.4, -0.2, 0.9), 42, 7, 0.9), (0.31, 0.445, 700, (-0.2, 0.1, 1), 44, 9, 0.9)):
        portal(pic, pic.at(u, v, z), ahead, radius, seed, power, roll=seed * 20)
    # The one that is going out: lightning and splinters.
    dead = pic.at(0.925, 0.20, 250)
    dead_turn = portal(pic, dead, (0.5, -0.3, 0.8), 42, 2, 0.0, roll=15)
    for i in range(7):
        a, b = i / 7 * 6.28, i / 7 * 6.28 + pic.rng.uniform(1.8, 3.4)
        edge = lambda x: dead + (dead_turn[:, 0] * math.cos(x) + dead_turn[:, 1] * math.sin(x)) * 42  # noqa: E731
        pic.bolt(edge(a), edge(b), 0.55, THREAD, 0.9, seed=i, branches=3, depth=6)
    pic.dot(dead, 70, np.array(THREAD) * 0.6)
    pic.rocks(110, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (170, 1100)), (1.5, 22), 3.0, avoid=[(0.66, 0.48, 0.46), (0.42, 0.3, 0.2), (0.545, 0.165, 0.12), (0.92, 0.2, 0.24), (0.31, 0.44, 0.09)])
    pic.dust(300, z=(6, 80), size=(0.003, 0.012), way=(0.3, 0.05, 1), length=4, colour=(0.7, 1.0, 1.0), power=0.8)
    pic.sky((-36, 14, 0), 1.0, layers=suns(pic, None, (0.13, 0.17, 0.035)))
    return dict(shade_left=0.25, bloom=0.42, haze=1500)


@picture("8-2", fov=42, seed=82)
def tides(pic):
    """Down turns over, the rocks begin to fall, and the claw has to open."""
    warm, cool = unit((0.70, 0.25, 0.45)), unit((-0.65, 0.45, 0.35))
    stone = binary(pic, warm, cool, 3.4, look=(200, 0, 0), lamps=[((0, 0.2, -1), (0.09, 0.15, 0.18), 55)])
    foot = pic.at(0.665, 0.545, 92)
    turn = turned(22, 16, -13)
    anchor = pic.model("alien_anchor", foot, turn=turn, strips=2.2, flames=0)
    orb = anchor.point("light_core")[0]
    pic.dot(orb, 26, np.array(TEAL) * 1.6)
    pic.lamp(orb + (0, 9, -10), TEAL, 4.5, 16)
    pic.rock(foot - turn[:, 1] * 43, 27, stone, 3, turn=turned(40, 20, 80), level=7, stretch=(1.35, 0.85, 1.25))
    up = turn[:, 1]
    # Rings of bent light, and rocks on their way along the new pull.
    for i in range(4):
        pic.ring(orb + up * (6 + i * 15), 22 + i * 17, 0.8 + 0.5 * i, np.array((0.16, 0.9, 0.95)) * (0.8 - 0.17 * i), normal=up)
    fall = unit((0.62, 0.72, 0.12))
    for _ in range(64):
        p = pic.at(pic.rng.uniform(0.0, 1.05), pic.rng.uniform(-0.02, 1.05), pic.rng.uniform(60, 330))
        u, v = pic.shows(p)
        r = 0.5 + 7.5 * pic.rng.random() ** 2.6
        if math.hypot((u - 0.665) * 1.78, v - 0.5) < 0.40 or math.hypot((u - 0.40) * 1.78, v - 0.35) < 0.15:
            continue
        pic.rock(p, r, stone, int(pic.rng.integers(6)), level=5)
        pic.streak(p, p - fall * r * pic.rng.uniform(6, 15), r * 0.75, np.array((0.28, 0.62, 0.70)) * 0.30, tail=1.3, sharp=2.4)
    pic.rocks(120, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (350, 1300)), (2, 34), 2.8, level=3, avoid=[(0.665, 0.5, 0.36)])
    ship = pic.at(0.415, 0.36, 50)
    pic.model("player_vanguard", ship, turn=aim(ship, orb + (0, 6, 0), 46), engines=1.4)
    pic.lamp(ship + (4, 9, 3), COOL, 1.3, 11)
    pic.volley(ship + (3, -1, 6), orb, 5, PULSE, 6, 0.15, (0.08, 0.9), 0.8)
    for u, v, z in ((0.90, 0.24, 130), (0.965, 0.34, 170)):
        p = pic.at(u, v, z)
        pic.model("alien_blinker", p, turn=aim(p, ship, 20), scale=1.3, strips=1.6, engines=1.4)
    pic.dust(260, z=(8, 90), size=(0.003, 0.010), way=fall * -1, length=3, colour=(0.7, 1.0, 1.0), power=0.7)
    pic.sky((10, 6, 0), 1.0, layers=suns(pic, (0.935, 0.60, 0.13), (0.11, 0.135, 0.045)))
    return dict(shade_left=0.25, bloom=0.42, haze=1500)


@picture("8-3", fov=42, seed=83)
def rifts(pic):
    """Three claws hold a wound in space open, and they come out of it."""
    warm, cool = unit((-0.72, 0.30, 0.10)), unit((0.55, 0.6, 0.45))
    stone = binary(pic, warm, cool, 2.4, look=(120, 0, 0), lamps=[((-0.2, 0.2, -1), (0.07, 0.12, 0.15), 55), ((0.4, 0.0, 0.9), (0.4, 0.6, 1.3), 18)])
    middle = pic.at(0.68, 0.46, 320)
    size = (800, 1280) if pic.quality == "final" else (400, 640)
    pic.sprite(sk.tear(size, 6.0, RIFT, (0.10, 0.30, 0.42), 0.20, 1.2), middle, pic.span(320) * 1.02, spin=-14, power=1.25)
    pic.lamp(middle - (0, 0, 70), RIFT, 3.0, 90, 30)
    anchors = ((0.455, 0.66, 245), (0.925, 0.50, 260), (0.665, 0.955, 235))
    for u, v, z in anchors:
        p = pic.at(u, v, z)
        claw = pic.model("alien_anchor", p, turn=_hang(middle - p, z), strips=2.0, flames=0)
        core = claw.point("light_core")[0]
        pic.dot(core, 24, np.array(TEAL) * 1.1)
        pic.lamp(core + (0, 0, -12), TEAL, 2.4, 14)
        for i in range(2):
            pic.bolt(core, middle + (core - middle) * 0.28 + pic.rng.normal(size=3) * 8, 0.42, (0.24, 0.9, 0.95), 0.8, seed=int(z) + i, branches=3, depth=6, crook=0.10)
        pic.rock(p - _hang(middle - p, z)[:, 1] * 38, 22, stone, int(z) % 6, level=6)
    prey = pic.at(0.60, 0.40, 150)
    for u, v, z, roll in ((0.60, 0.42, 128, 18), (0.735, 0.30, 170, -24), (0.765, 0.61, 150, 34), (0.665, 0.52, 230, 0), (0.70, 0.42, 280, 12)):
        p = pic.at(u, v, z)
        pic.model("alien_interceptor", p, turn=aim(p, pic.at(0.42, 0.55, 40), roll), scale=1.35, strips=1.8, engines=1.5)
    for _ in range(18):
        p = middle + pic.rng.normal(size=3) * (24, 52, 40) - (0, 0, 60)
        pic.model("alien_drone", p, turn=aim(p, pic.at(0.40, 0.55, 40), pic.rng.uniform(-40, 40)), scale=2.0, strips=1.8)
    ship = pic.at(0.405, 0.34, 50)
    pic.model("player_vanguard", ship, turn=aim(ship, prey, 34), engines=1.3)
    pic.lamp(ship + (4, 9, 5), (0.55, 0.75, 1.0), 1.5, 11)
    pic.volley(ship + (3, -0.5, 6), pic.at(0.60, 0.42, 128), 5, PULSE, 7, 0.17, (0.05, 0.92), 2)
    pic.explosion(pic.at(0.60, 0.245, 200), 11, seed=5, age=0.35, light=cool, sparks=60)
    fog(pic, 0.86, 0.80, 420, 300, 5.0, 0.6, light=cool, look=DEEP)
    pic.dust(240, z=(8, 90), size=(0.003, 0.010), colour=(0.7, 0.9, 1.0), power=0.8)
    pic.rocks(60, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (300, 1100)), (2, 30), 2.8, level=4, avoid=[(0.68, 0.46, 0.5), (0.4, 0.34, 0.2)])
    pic.sky((150, 0, 0), 1.0, changes=dict(rift=None))
    return dict(shade_left=0.3, bloom=0.42, haze=1500)


@picture("8-4", fov=44, seed=84)
def cracks(pic):
    """A Blinker with a thread of light on the way home."""
    warm, cool = unit((0.45, 0.45, 0.70)), unit((-0.75, 0.30, 0.10))
    stone = binary(pic, warm, cool, 3.2, look=(290, 0, 0), lamps=[((0, 0.4, -1), (0.12, 0.17, 0.22), 55)])
    gate = pic.at(0.70, 0.40, 128)
    ahead = unit((0.30, 0.05, 0.95))
    portal(pic, gate, ahead, 27, 4, 1.0, glow=(1.0, 0.62, 0.24), far=(0.34, 0.22, 0.75), tint=(0.03, 0.02, 0.10), roll=35)
    prey = pic.at(0.60, 0.545, 54)
    turn = aim(prey, gate + (0, 0, 8), 24)
    blink = pic.model("alien_blinker", prey, turn=turn, scale=1.25, strips=2.2, engines=1.7, flame_length=0.7)
    pic.lamp(prey + (2, 8, 0), (0.8, 0.6, 1.0), 2.0, 8)
    # Where it was a moment ago: pictures of itself that fade.
    trail = curve([pic.at(0.30, 0.85, 30), pic.at(0.44, 0.35, 48), pic.at(0.56, 0.62, 62), prey], 120)
    for k, power in ((40, 0.3), (72, 0.6)):
        ghost = glow_material(f"echo{k}", (0.36, 0.22, 1.0), power, rim=2.0)
        pic.model("alien_blinker", trail[k], turn=aim(trail[k], trail[min(k + 8, 119)], 24), scale=1.25, ghost=ghost, flames=0)
    pic.ribbon(np.concatenate([trail[30:], [blink.world((0, 0, 5)), gate]]), 0.22, np.array(THREAD) * 5, sharp=2.2, fade=np.linspace(0.1, 1, 92))
    pic.ribbon(np.concatenate([trail[30:], [blink.world((0, 0, 5)), gate]]), 1.7, np.array(THREAD) * 0.45, sharp=4, fade=np.linspace(0.1, 1, 92))
    ship = pic.at(0.425, 0.665, 36)
    pic.model("player_vanguard", ship, turn=aim(ship, prey, -40), engines=1.7, flame_length=1.1)
    pic.lamp(ship + (4, 8, 5), WARM, 1.6, 10)
    pic.volley(ship + (2, 1, 6), prey + (3, 2, 4), 4, PULSE, 6, 0.13, (0.10, 0.9), 0.8)
    for u, v, z, look, seed in ((0.265, 0.235, 420, (0.6, 0.0, 0.8), 6), (0.93, 0.80, 330, (-0.5, 0.3, 0.8), 8)):
        portal(pic, pic.at(u, v, z), look, 34, seed, 1.0, far=(0.34, 0.22, 0.75), tint=(0.03, 0.02, 0.10), roll=seed * 9)
    pic.rock(pic.at(1.04, 0.34, 70), 20, stone, 2, level=7)
    pic.rock(pic.at(0.60, 1.10, 62), 15, stone, 4, level=7)
    pic.rock(pic.at(0.02, 0.06, 60), 12, stone, 1, level=7)
    pic.rocks(130, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (100, 900)), (1.5, 26), 2.6, avoid=[(0.69, 0.41, 0.32), (0.42, 0.66, 0.24), (0.265, 0.235, 0.13), (0.93, 0.8, 0.15), (0.52, 0.5, 0.14)])
    pic.dust(320, z=(6, 80), size=(0.003, 0.012), way=(-0.15, 0, 1), length=4, colour=(0.8, 0.9, 1.0), power=0.8)
    pic.sky((60, -2, 0), 1.1, layers=suns(pic, (0.50, 0.10, 0.06), None), changes=dict(rift=None))
    return dict(shade_left=0.3, bloom=0.42, haze=1200)


@picture("8-5", fov=42, seed=85)
def riftweaver(pic):
    """She never turns her back, but her threads do."""
    warm, cool = unit((0.68, 0.30, 0.55)), unit((-0.60, 0.50, 0.45))
    stone = binary(pic, warm, cool, 4.0, look=(10, 0, 0), lamps=[((0, 0.2, -1), (0.05, 0.08, 0.10), 60)])
    place = pic.at(0.64, 0.46, 255)
    turn = turned(192, -4, 9)
    weaver = pic.model("boss_riftweaver", place, turn=turn, strips=2.0, engines=1.5, part_strips={"loom": 2.4}, flames=0)
    for name in ("muzzle_eye_l", "muzzle_eye_r"):
        p = weaver.point(name)[0]
        pic.dot(p, 13, np.array(TEAL) * 1.4)
        pic.lamp(p + turn[:, 2] * 9, TEAL, 1.8, 14)
    pic.lamp(weaver.point("light_loom")[0], (0.6, 0.4, 1.0), 5.0, 50)
    pic.dot(weaver.point("light_loom")[0], 110, np.array((0.42, 0.26, 1.0)) * 0.7)
    behind = place - turn[:, 2] * 105 + (0, 4, 0)
    portal(pic, behind, -turn[:, 2], 88, 6, 0.9, glow=THREAD, far=(0.40, 0.20, 0.80), tint=(0.05, 0.02, 0.12))
    # The threads go in behind her and come out behind the ship.
    ship = pic.at(0.375, 0.655, 92)
    pic.model("player_vanguard", ship, turn=aim(ship, place + (-20, -30, 0), -40), engines=1.5, flame_length=1.2)
    pic.lamp(ship + (5, 10, 4), WARM, 1.6, 12)
    exit_ = pic.at(0.215, 0.80, 70)
    portal(pic, exit_, (0.62, 0.30, 0.72), 15, 9, 1.0, glow=THREAD, far=(0.40, 0.20, 0.80), tint=(0.05, 0.02, 0.12), roll=20)
    for i in range(5):
        goal = ship + (pic.rng.uniform(-6, 12), pic.rng.uniform(-9, 11), pic.rng.uniform(8, 40))
        line = curve([exit_, exit_ + (goal - exit_) * 0.35 + (0, 3.5 * (i - 2), 0), goal, goal + (goal - exit_) * 0.7 + (0, 4 * (i - 2), 0)], 60)
        pic.ribbon(line, 0.16, np.array(THREAD) * 6, sharp=2.2, fade=np.linspace(1.2, 0.1, 60))
        pic.ribbon(line, 1.1, np.array(THREAD) * 0.5, sharp=4, fade=np.linspace(1.2, 0.1, 60))
    pic.volley(ship + (3, 2, 7), weaver.world((-20, 10, 50)), 5, PULSE, 9, 0.2, (0.06, 0.8), 2)
    for u, v, z in ((0.915, 0.18, 210), (0.955, 0.66, 190)):
        p = pic.at(u, v, z)
        pic.model("alien_blinker", p, turn=aim(p, ship, 25), scale=1.5, strips=2.0, engines=1.5)
    pic.rocks(100, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (320, 1300)), (2, 36), 2.8, level=4, avoid=[(0.64, 0.46, 0.44), (0.375, 0.65, 0.14), (0.215, 0.8, 0.16)])
    fog(pic, 0.60, 0.92, 330, 230, 3.0, 0.5, light=cool, look=DEEP)
    pic.dust(260, z=(8, 100), size=(0.003, 0.010), colour=(0.8, 0.85, 1.0), power=0.8)
    pic.sky((-2, 14, 0), 1.0, layers=suns(pic, (0.985, 0.36, 0.13), (0.14, 0.13, 0.04)))
    return dict(shade_left=0.25, bloom=0.42, haze=1300)


# --- chapter 9, Citadel Line: black slabs and bronze in front of a golden sun -------------------

SUN = (1.0, 0.72, 0.40)
EMBERS = (1.0, 0.56, 0.14)
SHIELD = (0.58, 0.36, 1.0)
BRASS = dict(albedo=(0.16, 0.10, 0.06), light_color=(1.5, 0.95, 0.5), ambient=(0.07, 0.04, 0.022))


def citadel(pic, sun, strength=3.2, sky=1.2, look=(0, 0, 0), lamps=()):
    pic.sun(sun, SUN, strength, 1.5)
    pic.surround(sky, look=look, flat=(0.010, 0.008, 0.007), lamps=lamps)
    return rock_material("citadel", (0.12, 0.095, 0.075), (0.26, 0.16, 0.08))


def on_deck(plate, x, z, y=14.0):
    """A place on the deck of a slab of the ring."""
    return plate.world((x, y, z))


@picture("9-1", fov=42, seed=91)
def breach(pic):
    """Twelve towers look outwards. Nobody looks behind."""
    sun = unit((0.55, 0.32, 0.77))
    stone = citadel(pic, sun, 5.5, 1.0, look=(0, 0, 0), lamps=[((-0.7, 0.3, -0.7), (0.20, 0.17, 0.20), 55), ((0.6, 0.2, 0.7), (1.6, 1.0, 0.5), 25)])
    turn = turned(-28, 9, 0) @ pose(0, -1.18, 0) @ pose(0.35)
    pic.sun((-0.65, 0.35, -0.6), (0.75, 0.80, 1.0), 0.7, softness=20)
    place = pic.at(0.685, 0.51, 440)
    plate = pic.model("alien_plate", place, turn=turn, strips=2.0, engines=1.5)
    out = turn[:, 1]
    middle = on_deck(plate, 0, 0)
    rod = pic.model("alien_projector", middle, turn=turn, strips=2.2, scale=1.5, flames=0)
    pic.dot(rod.point("light_crystal")[0], 34, np.array(SHIELD) * 1.6)
    pic.lamp(rod.point("light_crystal")[0], SHIELD, 2.5, 44)
    pic.dome(middle, 128, SHIELD, 0.85, turn, 4, part=lambda n: n @ out > -0.02)
    goal = pic.at(0.16, 0.30, 260)
    for i, (x, z) in enumerate(((-86, -86), (86, -86), (-86, 86), (86, 86), (0, -98), (-98, 0))):
        foot = on_deck(plate, x, z)
        aim_ = turn.T @ unit(goal - foot)
        yaw, pitch = math.atan2(aim_[0], aim_[2]), -math.asin(np.clip(aim_[1], -1, 1))
        gun = pic.model("alien_turret", foot, turn=turn, scale=1.45, strips=2.0, flames=0, poses={"house": pose(yaw), "barrels": pose(yaw, pitch)})
        start = gun.world((0, 11, 0)) + unit(goal - foot) * 26
        pic.dot(start, 9, np.array(PLASMA) * 1.2)
        if i in (0, 2, 4, 5):
            pic.volley(start, goal + pic.rng.normal(size=3) * 26, 4, PLASMA, 13, 0.42, (0.04, 0.7), 4)
    for u, v, z, k in ((0.955, 0.80, 620, 10), (0.30, 0.68, 900, -4), (0.115, 0.61, 1300, -10), (0.02, 0.57, 1800, -14)):
        far = pic.model("alien_plate", pic.at(u, v, z), turn=turned(-28 - k, 9, 0) @ pose(0, -1.18, 0) @ pose(0.35), strips=2.2, engines=1.5)
        pic.dome(far.world((0, 14, 0)), 128, SHIELD, 0.5, far.turn, 3, part=lambda n, o=far.turn[:, 1]: n @ o > -0.02)
    # Round the edge, where the light comes from.
    ship = pic.at(0.435, 0.235, 64)
    pic.model("player_vanguard", ship, turn=aim(ship, plate.world((-60, -40, 190)), -34), engines=1.6, flame_length=1.4)
    pic.lamp(ship + (4, 10, 4), SUN, 2.2, 13)
    pic.rocks(60, stone, pic.box((-0.1, 1.1), (0.45, 1.1), (300, 1500)), (3, 36), 2.8, level=4, avoid=[(0.70, 0.5, 0.52), (0.47, 0.2, 0.14)])
    pic.dust(200, z=(10, 120), size=(0.003, 0.009), colour=(1.0, 0.85, 0.6), power=0.8)
    star = pic.star("yellow", 0.895, 0.16, 0.20, SUN, corona=2.7)
    pic.sky((-20, 4, 0), 1.5, layers=[star])
    return dict(shade_left=0.2, bloom=0.42, haze=3000, streak=0.05)


@picture("9-2", fov=50, seed=92)
def radar(pic):
    """Low over the deck, between three lights that never stop looking."""
    sun = unit((0.30, 0.10, 0.95))
    stone = citadel(pic, sun, 3.2, 0.9, look=(180, 0, 0), lamps=[((-0.4, 0.7, -0.6), (0.17, 0.16, 0.22), 50)])
    # Slabs side by side make a floor that runs to the sun.
    floor = -26.0
    turn = turned(8, 0, 0)
    for i in range(-3, 4):
        for k in range(0, 7):
            at = turn @ np.array((i * 266 + (k % 2) * 60, floor - 14, 100 + k * 266))
            if at[2] < 40 and abs(at[0]) > 300:
                continue
            pic.model("alien_plate", at, turn=turn, strips=1.4, engines=1.0)
    pale = (1.0, 0.80, 0.42)
    for x, z, yaw, lift, size in ((33, 118, -62, 12, 1.25), (-52, 235, 52, 9, 1.4), (92, 330, -105, 18, 1.5), (-20, 520, -40, 14, 1.6)):
        foot = turn @ np.array((x, floor, z))
        gaze = turned(yaw, lift)[:, 2]
        look = pose(math.radians(yaw), -math.radians(lift))
        dish = pic.model("alien_radar", foot, turn=turn, scale=size, strips=2.2, poses={"yoke": pose(math.radians(yaw)), "dish": look}, flames=0)
        eye = dish.world((0, 26, 0)) + turn @ gaze * 7 * size
        way = turn @ gaze
        far = eye + way * 420
        if far[2] < 14:
            far = eye + way * ((eye[2] - 14) / max(-way[2], 1e-3))
        long = np.linalg.norm(far - eye)
        pic.cone(eye, far, 4 * size, 4 * size + long * 0.17, np.array(pale) * 0.55, tail=1.3, sharp=2.2)
        pic.cone(eye, eye + (far - eye) * 0.6, 3 * size, 3 * size + long * 0.06, np.array(pale) * 0.45, tail=1.4, sharp=2.4)
        pic.dot(eye, 15 * size, np.array(pale) * 1.6)
        pic.dot(eye, 4.5 * size, (12, 10, 6))
        pic.lamp(eye + way * 12, pale, 2.4, 26)
    for x, z in ((-120, 180), (70, 210), (150, 260), (-30, 340)):
        foot = turn @ np.array((x, floor, z))
        pic.model("alien_turret", foot, turn=turn, scale=1.35, strips=2.0, flames=0, poses={"house": pose(0.7), "barrels": pose(0.7, -0.4)})
    ship = pic.at(0.475, 0.735, 52)
    pic.model("player_vanguard", ship, turn=turned(14, 1, -9), engines=0.55, strips=0.6, flame_length=0.5)
    pic.lamp(ship + (-5, 8, 5), (0.75, 0.75, 1.0), 0.9, 10)
    pic.rocks(40, stone, pic.box((-0.1, 1.1), (-0.05, 0.42), (300, 1600)), (4, 44), 2.6, level=4, avoid=[(0.60, 0.40, 0.2)])
    pic.dust(260, z=(8, 120), size=(0.003, 0.009), colour=(1.0, 0.85, 0.6), power=0.9)
    star = pic.star("yellow", 0.72, 0.455, 0.17, SUN, corona=2.7)
    pic.sky((160, 6, 0), 1.4, layers=[star])
    return dict(shade_left=0.3, bloom=0.42, haze=1500, haze_gain=0.9, streak=0.05)


@picture("9-3", fov=46, seed=93)
def landing(pic):
    """Three ships in the valley, and the gun that waits for them."""
    sun = unit((-0.35, 0.42, 0.84))
    stone = citadel(pic, sun, 5.0, 1.0, look=(90, 0, 0), lamps=[((0.6, 0.4, -0.7), (0.20, 0.17, 0.20), 50)])
    course = curve([pic.at(0.40, 0.56, 150), pic.at(0.47, 0.44, 290), pic.at(0.53, 0.38, 460), pic.at(0.57, 0.36, 800)], 100)
    for k, roll in ((0, -6), (38, 4), (66, -3)):
        ahead = unit(course[k + 4] - course[k])
        ship = pic.model("ally_lander", course[k], turn=aim((0, 0, 0), ahead, roll), strips=2.2, engines=1.3, scale=0.95)
        for name in ("beacon_fin_l", "beacon_fin_r"):
            pic.dot(ship.point(name)[0], 4, (2.2, 1.2, 0.3))
        pic.lamp(ship.world((-30, 30, -30)), (1.0, 0.8, 0.6), 0.6, 40)
    # The walls of the valley: slabs on edge, on both sides.
    right, left = turned(0, 0, 80), turned(0, 0, -80)
    for z in (180, 450, 720, 990):
        pic.model("alien_plate", (176, -46, z), turn=right, strips=2.0, engines=1.4)
        pic.model("alien_plate", (-215, -80, z + 100), turn=left, strips=2.0, engines=1.4)
    foot = np.array((95.0, -34.0, 128.0))
    guns = turned(-38, 0, 0) @ pose(0, 0, 0.30)
    gun = pic.model("alien_siege_gun", foot, turn=guns, scale=1.35, strips=2.2, part_strips={"breech": 4.5}, poses={"shutter_r": pose(roll=-1.5), "shutter_l": pose(roll=1.5), "barrel": pose(0, -0.10)}, flames=0)
    breech = gun.point("light_breech")[0]
    pic.dot(breech, 26, np.array(EMBERS) * 1.9)
    pic.lamp(breech + (0, 7, -8), EMBERS, 6.0, 18)
    mouth = gun.world((0, 26, 41))
    pic.dot(mouth, 13, np.array(EMBERS) * 1.4)
    pic.beam(mouth, course[38] + (6, 3, 0), 0.8, DANGER, 0.55)
    for z, side in ((300, 1), (520, 1), (420, -1)):
        far = np.array((132.0 if side > 0 else -150.0, -30.0 if side > 0 else -60.0, z))
        other = pic.model("alien_siege_gun", far, turn=turned(-70 * side, 0, 0) @ pose(0, 0, 0.35 * side), scale=1.35, strips=2.2, flames=0)
        pic.dot(other.world((0, 21, -13)), 20, np.array(EMBERS) * 1.0)
    pic.explosion(course[38] + (28, 22, -20), 11, seed=4, age=0.35, light=sun, sparks=60)
    ship = pic.at(0.545, 0.735, 60)
    pic.model("player_vanguard", ship, turn=aim(ship, breech + (0, 0, 10), -38), engines=1.5)
    pic.lamp(ship + (-6, 9, 4), SUN, 1.6, 12)
    pic.volley(ship + (3, 1, 6), breech, 6, PULSE, 6, 0.16, (0.08, 0.92), 0.8)
    pic.rocks(40, stone, pic.box((-0.1, 1.1), (-0.05, 0.35), (500, 1800)), (4, 40), 2.6, level=4, avoid=[(0.53, 0.38, 0.12)])
    fog(pic, 0.50, 0.92, 420, 230, 6.0, 0.6, 2.4, sun, BRASS)
    pic.dust(220, z=(8, 120), size=(0.003, 0.010), colour=(1.0, 0.85, 0.6), power=0.8)
    star = pic.star("yellow", 0.44, 0.10, 0.17, SUN, corona=2.7)
    pic.sky((96, 10, 0), 1.5, layers=[star])
    return dict(shade_left=0.3, bloom=0.42, haze=1300, streak=0.05)


@picture("9-4", fov=38, seed=94)
def cruiser(pic):
    """Whichever flank faces you will fire. So come from the front."""
    sun = unit((0.62, 0.50, 0.35))
    citadel(pic, sun, 4.2, 1.2, look=(260, 0, 0), lamps=[((-0.5, 0.2, -0.9), (0.19, 0.15, 0.17), 50), ((0.0, -1.0, 0.0), (0.30, 0.17, 0.08), 40)])
    place = pic.at(0.665, 0.44, 330)
    turn = turned(238, -11, 7)
    hulk = pic.model("alien_cruiser", place, turn=turn, strips=2.0, engines=1.5, part_damage={"projector_1": 0.6, "hull": 0.12})
    foes = [pic.at(0.15, 0.88, 300), pic.at(0.24, 1.02, 260)]
    for i in range(1, 7):
        start, _, _ = hulk.point(f"muzzle_battery_{i}")
        if start[2] < place[2] + 20:
            pic.dot(start, 15, np.array(PLASMA) * 1.8)
            pic.lamp(start - (0, 0, 8), PLASMA, 2.0, 14)
            for goal in foes:
                pic.volley(start, goal, 5, PLASMA, 15, 0.6, (0.04, 0.8), 9)
    # The shield of the projectors that still stand: a skin of light over the stern.
    for i in (2, 3, 4):
        p = hulk.point(f"smoke_projector_{i}")[0]
        pic.dome(p, 38, SHIELD, 0.7, None, 3)
    lost = hulk.point("smoke_projector_1")[0]
    pic.explosion(lost, 17, seed=6, age=0.25, light=sun, sparks=110)
    pic.splinters(lost, 16, 16, (1.4, 4.0), "alienFortress", seed=3)
    ship = pic.at(0.405, 0.355, 74)
    pic.model("player_vanguard", ship, turn=aim(ship, hulk.world((0, 20, 60)), -40), engines=1.6, flame_length=1.2)
    pic.lamp(ship + (5, 10, 2), SUN, 1.4, 12)
    pic.volley(ship + (3, 0.5, 7), lost, 6, PULSE, 11, 0.24, (0.05, 0.9), 2)
    for u, v, z in ((0.90, 0.80, 210), (0.96, 0.70, 250), (0.845, 0.88, 190)):
        p = pic.at(u, v, z)
        pic.model("alien_interceptor", p, turn=aim(p, ship, 30), scale=1.3, strips=1.8, engines=1.5)
    for u, v, z in ((0.22, 0.17, 1500), (0.07, 0.24, 2000)):
        pic.model("alien_plate", pic.at(u, v, z), turn=turned(30, 20, 20), strips=2.4, engines=1.5, scale=1.2)
    pic.dust(200, z=(8, 120), size=(0.003, 0.009), colour=(1.0, 0.85, 0.6), power=0.8)
    world = pic.planet("desert", 0.12, 0.96, 0.44, unit((0.75, 0.5, 0.0)), np.array(SUN) * 2.2, turn=70, spin=(14, -18), palette=sk.spec(9)["planets"][0]["palette"])
    pic.sky((-128, -18, 0), 1.6, layers=[world])
    return dict(shade_left=0.25, bloom=0.42, haze=3000)


@picture("9-5", fov=46, seed=95)
def bastion(pic):
    """Nine hundred metres of fortress, and one slit that no gun can reach."""
    sun = unit((0.30, 0.33, 0.90))
    citadel(pic, sun, 6.5, 0.9, look=(0, 0, 0), lamps=[((-0.6, 0.6, -0.6), (0.20, 0.17, 0.19), 55)])
    pic.sun((-0.6, 0.6, -0.5), (0.85, 0.80, 0.85), 0.5, softness=20)
    place = pic.at(0.695, 0.505, 860)
    turn = turned(17, 19, -3)
    cages = {}
    for n in (1, 2, 3):
        cages[f"cage_{n}_a"], cages[f"cage_{n}_b"] = pose(0, -2.09), pose(0, 2.09)
    goal = pic.at(0.33, 0.70, 170)
    a = turn.T @ unit(goal + (-30, -30, 0) - (place + turn @ np.array((-125, 150, -250))))
    gun_yaw, gun_pitch = math.atan2(a[0], a[2]), -math.asin(a[1])
    fort = pic.model("boss_bastion", place, turn=turn, strips=2.4, engines=2.4,
                     poses={**cages, "cannon_mount": pose(gun_yaw), "cannon": pose(gun_yaw, gun_pitch), "cannon_iris": pose(gun_yaw, gun_pitch, 0.52)})  # fmt: skip
    for n in (1, 2, 3):
        p = fort.point(f"light_reactor_{n}")[0]
        pic.lamp(p + turn[:, 1] * 22, EMBERS, 9.0, 46)
        pic.dot(p + turn[:, 1] * 16, 60, np.array(EMBERS) * 1.1)
    for x in (-92, 92):
        for z in (-380, -120, 0, 130, 260, 390):
            foot = fort.world((x, 100, z))
            a = turn.T @ unit(goal - foot)
            yaw, pitch = math.atan2(a[0], a[2]), -math.asin(np.clip(a[1], -0.2, 1))
            gun = pic.model("alien_turret", foot, turn=turn, scale=1.5, strips=2.2, flames=0, poses={"house": pose(yaw), "barrels": pose(yaw, pitch)})
            if z < 100:
                start = gun.world((0, 11, 0)) + unit(goal - foot) * 26
                pic.volley(start, goal + pic.rng.normal(size=3) * 24, 4, PLASMA, 17, 0.5, (0.05, 0.75), 5)
    mouth, way = fort.posed("muzzle_cannon", "cannon", pose(gun_yaw, gun_pitch))
    pic.dot(mouth, 62, np.array(DANGER) * 1.1)
    pic.dot(mouth, 22, (9, 4, 3))
    pic.lamp(mouth + way * 12, (1.0, 0.25, 0.12), 3.0, 40)
    pic.beam(mouth, mouth + way * 560, 5.0, DANGER, 0.8)
    ship = pic.at(0.435, 0.815, 130)
    pic.model("player_vanguard", ship, turn=aim(ship, fort.world((0, 50, -380)), -24), engines=1.7, flame_length=1.6)
    pic.lamp(ship + (4, 11, 2), SUN, 1.8, 14)
    for _ in range(12):
        p = pic.at(pic.rng.uniform(0.7, 1.0), pic.rng.uniform(0.10, 0.36), pic.rng.uniform(420, 760))
        pic.model("alien_interceptor", p, turn=aim(p, goal, pic.rng.uniform(-40, 40)), scale=1.8, strips=2, engines=1.6)
    fog(pic, 0.62, 0.99, 560, 330, 5.0, 0.7, 2.4, sun, BRASS)
    pic.dust(200, z=(10, 160), size=(0.003, 0.009), colour=(1.0, 0.85, 0.6), power=0.8)
    star = pic.star("yellow", 0.60, 0.17, 0.20, SUN, corona=2.7)
    pic.sky((-30, 2, 0), 1.7, layers=[star])
    return dict(shade_left=0.25, bloom=0.42, haze=2600, haze_gain=0.9, streak=0.05)


# --- chapter 10, Null Crown: no colour left but the fire around the hole ------------------------

FIRE = (1.0, 0.74, 0.47)
CROWN = (1.0, 0.77, 0.42)
WELL = (0.45, 0.75, 1.0)
ASH = dict(albedo=(0.10, 0.065, 0.045), light_color=(1.9, 0.95, 0.42), ambient=(0.055, 0.035, 0.028))


def null(pic, sun, strength=3.0, sky=1.3, look=(0, 0, 0), lamps=()):
    pic.sun(sun, FIRE, strength, 4)
    pic.surround(sky, look=look, flat=(0.008, 0.008, 0.010), lamps=lamps)
    return rock_material("null", (0.075, 0.072, 0.072), (0.15, 0.125, 0.11))


def hole(pic, u, v, radius, tilt=79, roll=-14, inner=2.7, outer=9.5):
    """The black hole of the chapter in the sky of a picture; `radius` of its shadow as a share of the height."""
    disc = dict(sk.spec(10)["star"]["disc"], inner=inner, outer=outer)
    way = pic.lens.ray(u, v)
    distance = 2.6 / (2 * radius * pic.lens.tan) / 1.0
    return sk.hole_program(tuple(way * distance / way[2]), 1.0, disc, tilt, roll, time=20.0)


@picture("10-1", fov=48, seed=101)
def crossing(pic):
    """In the lee of a rock, while the stream goes by. The lamps mark the way."""
    sun = unit((0.25, 0.60, 0.70))
    stone = null(pic, sun, 5.0, 1.2, look=(0, 0, 0), lamps=[((0.2, 0.6, 0.7), (2.0, 1.0, 0.45), 35), ((-0.4, 0.2, -0.9), (0.10, 0.09, 0.11), 55)])
    flow = unit((-0.90, -0.10, -0.40))
    shield = pic.at(0.775, 0.655, 92)
    pic.rock(shield, 27, stone, 4, turn=turned(30, 10, 40), level=7, stretch=(1.0, 0.9, 1.25))
    lee = shield + flow * 34
    # The stream breaks on the rock and leaves a calm wake.
    for _ in range(620):
        z = pic.rng.uniform(62, 560)
        p = pic.at(pic.rng.uniform(-0.1, 1.15), pic.rng.uniform(0.25, 1.1), z)
        off = p - shield
        along = off @ flow
        side = off - flow * along
        gap = np.linalg.norm(side)
        if along > -30 and gap < 27 * (1.12 + 0.0012 * max(along, 0)):
            continue
        k = pic.rng.random()
        long = pic.rng.uniform(8, 36) * (0.6 + z / 260)
        pic.streak(p, p - flow * long, (0.05 + 0.32 * k**3) * (0.5 + z / 150), np.array((1.0, 0.30 + 0.22 * k, 0.06 + 0.12 * k)) * (0.12 + 2.4 * k**4), tail=0.9, sharp=2.6)
    for i in range(11):
        a = i / 11 * 6.28
        out = np.cross(flow, unit(np.cross(flow, (0, 1, 0)))) * math.sin(a) + unit(np.cross(flow, (0, 1, 0))) * math.cos(a)
        line = curve([shield - flow * 38 + out * 9, shield - flow * 14 + out * 27, shield + flow * 14 + out * 31, shield + flow * 90 + out * 32], 40)
        pic.ribbon(line, np.linspace(0.25, 0.7, 40), np.array((1.0, 0.36, 0.09)) * 0.7, sharp=3, fade=np.linspace(1.6, 0.05, 40))
    buoys = [lee + (-2, 7, -4), pic.at(0.40, 0.44, 210), pic.at(0.31, 0.375, 380), pic.at(0.255, 0.34, 620)]
    for i, p in enumerate(buoys):
        buoy = pic.model("prop_buoy", p, (20 + 40 * i, 6, 10), 1.3 if i == 0 else 1.6, strips=2.4, flames=0)
        top = buoy.point("beacon_top")[0]
        pic.dot(top, 9 + 6 * i, (0.5, 1.5, 2.0))
        pic.dot(top, 2 + 1.6 * i, (9, 13, 16))
        pic.lamp(top, (0.6, 0.9, 1.0), 2.0, 14)
    ship = pic.at(0.525, 0.745, 50)
    pic.model("player_vanguard", ship, turn=turned(52, 4, -26), engines=1.1, flame_length=0.7)
    pic.lamp(ship + (5, 7, 6), (0.7, 0.9, 1.0), 1.4, 10)
    for u, v, z, r, seed in ((0.07, 0.98, 80, 18, 2), (0.34, 0.60, 320, 32, 5), (0.94, 0.30, 420, 44, 1)):
        pic.rock(pic.at(u, v, z), r, stone, seed, level=7)
    pic.rocks(70, stone, pic.box((-0.1, 1.1), (0.35, 1.1), (180, 1100)), (2, 34), 2.6, level=4, avoid=[(0.77, 0.65, 0.36), (0.52, 0.74, 0.2), (0.4, 0.44, 0.08), (0.31, 0.37, 0.06)])
    fog(pic, 0.30, 0.86, 300, 230, 6.0, 0.6, 2.0, sun, ASH)
    pic.sky((0, 0, 0), 1.0, hole=hole(pic, 0.655, 0.235, 0.115, 76, -12))
    return dict(shade_left=0.35, bloom=0.40, exposure=0.92, haze=1400)


@picture("10-2", fov=36, seed=102)
def aces(pic):
    """Four of a kind, with the crown behind them."""
    sun = unit((0.05, 0.60, 0.80))
    null(pic, sun, 2.4, 1.0, look=(180, 0, 0), lamps=[((-0.7, 0.3, -0.8), (0.16, 0.14, 0.17), 35), ((0.8, -0.2, -0.5), (0.18, 0.09, 0.05), 35)])
    ship = pic.at(0.33, 0.755, 42)
    for i, ((u, v, z), roll, yaw) in enumerate((((0.605, 0.575, 33), -13, 200), ((0.795, 0.385, 47), 24, 206), ((0.475, 0.335, 54), -34, 193), ((0.655, 0.195, 70), 9, 199))):
        p = pic.at(u, v, z)
        ace = pic.model("alien_ace", p, turn=turned(yaw, -5, roll), scale=1.0, strips=0.3, engines=1.1, flames=0.4, flame_length=0.5)
        pic.lamp(p + (-5, 6, -8), (0.80, 0.82, 1.0), 0.28, 10)
        pic.lamp(p + (2, 7, 7), FIRE, 0.5, 9)
        if i in (0, 2):
            pic.volley(ace.point("muzzle_nose")[0], ship + (-9 + 5 * i, 6, 0), 2, (1.0, 0.2, 0.72), 3.0, 0.07, (0.3, 0.7), 0.8)
    pic.model("player_vanguard", ship, turn=aim(ship, pic.at(0.56, 0.50, 90), -34), engines=1.5, flame_length=0.8)
    pic.lamp(ship + (3, 7, 3), FIRE, 1.7, 9)
    pic.dust(240, z=(6, 80), size=(0.003, 0.010), colour=(1.0, 0.8, 0.6), power=0.9)
    pic.sky((150, 8, 0), 1.1, hole=hole(pic, 0.625, 0.40, 0.205, 82, -9))
    return dict(shade_left=0.35, bloom=0.42, focus=36, blur=0.0025)


@picture("10-3", fov=42, seed=103)
def fleet(pic):
    """Against the pull: one line, and everything the engines have."""
    sun = unit((-0.55, 0.60, 0.35))
    stone = null(pic, sun, 3.4, 1.3, look=(260, 0, 0), lamps=[((0.6, 0.2, -0.7), (0.17, 0.20, 0.28), 50)])
    core = pic.at(0.815, 0.70, 270)
    well = sk.well(1024 if pic.quality == "final" else 512, tilt=72, roll=-24)
    pic.sprite(well, core, 262, power=1.25)
    pic.lamp(core - (0, 0, 70), WELL, 4.0, 90, 30)
    pull = lambda p: unit(core - p)  # noqa: E731
    lost = pic.at(0.625, 0.515, 140)
    turn = aim(lost, core, 18) @ pose(0.55, 0.2)
    hulk = pic.model("ship_freighter", lost, turn=turn, scale=0.86, strips=1.0, engines=0.0, flames=0, damage=0.12, embers=0.4, part_damage={"engine_l": 0.7})
    pic.lamp(hulk.point("light_bridge")[0] + (0, 5, -5), (1.0, 0.75, 0.45), 1.6, 9)
    for u, v, z, yaw, size in ((0.90, 0.40, 330, 150, 1.0), (0.665, 0.875, 300, 20, 0.95)):
        p = pic.at(u, v, z)
        pic.model("ship_tanker" if size < 1 else "ship_freighter", p, turn=aim(p, core, yaw) @ pose(0.4, 0.3), scale=size, strips=1.4, engines=0, flames=0, damage=0.2)
        for k in range(5):
            q = p + pic.rng.normal(size=3) * 14
            pic.streak(q, q + pull(q) * pic.rng.uniform(20, 70), 0.8, np.array(WELL) * 0.7, tail=1.2)
    ship = pic.at(0.325, 0.305, 64)
    hull = pic.model("player_vanguard", ship, turn=turned(262, 14, 36), engines=2.0, flame_length=1.8)
    pic.lamp(ship + (-2, 9, -4), FIRE, 1.6, 11)
    tail, hook = hull.world((0, -0.2, -6.3)), hulk.world((0, 6, 40))
    line = curve([tail, tail * 0.5 + hook * 0.5 + (0, -0.6, 0), hook], 50)
    pic.ribbon(line, 0.11, (1.4, 6.0, 8.0), sharp=2)
    pic.ribbon(line, 0.75, (0.10, 0.60, 0.95), sharp=4)
    pic.dot(hook, 5, (0.4, 1.6, 2.4))
    # Everything loose is on its way down, faster and faster.
    for _ in range(260):
        p = pic.at(pic.rng.uniform(0.35, 1.1), pic.rng.uniform(0.2, 1.1), pic.rng.uniform(110, 330))
        d = np.linalg.norm(p - core)
        if d < 60:
            continue
        spin = unit(np.cross(core - p, (0.3, 0.2, 1)))
        way = unit(pull(p) + spin * 0.8)
        pic.streak(p + way * pic.rng.uniform(4, 16) * (90 / d + 0.3), p, pic.rng.uniform(0.08, 0.34), np.array((0.55, 0.80, 1.0)) * pic.rng.uniform(0.2, 1.8), tail=0.8)
    pic.splinters(lost + (12, -6, 6), 16, 14, (0.8, 2.6), "freighter", seed=6)
    pic.rocks(60, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (300, 1200)), (2, 34), 2.6, level=4, avoid=[(0.80, 0.68, 0.36), (0.62, 0.49, 0.3), (0.39, 0.34, 0.2)])
    pic.dust(200, z=(8, 90), size=(0.003, 0.009), colour=(0.8, 0.9, 1.0), power=0.8)
    pic.sky((225, 0, 0), 1.3, hole=hole(pic, 0.10, 0.14, 0.055, 80, -20))
    return dict(shade_left=0.3, bloom=0.42, haze=1800)


@picture("10-4", fov=40, seed=104)
def anchors(pic):
    """Skim the well, steal its speed, and the fists have to open."""
    sun = unit((-0.50, 0.55, 0.55))
    stone = null(pic, sun, 4.0, 1.3, look=(60, 0, 0), lamps=[((0.4, 0.3, -0.9), (0.22, 0.20, 0.22), 50)])
    place = pic.at(0.665, 0.49, 430)
    turn = turned(24, -10, 12)

    ring = pic.model("alien_crown_anchor", place, turn=turn, strips=2.2, part_strips={"clamp_*": 5.0}, flames=0, poses=_open_fingers())
    well = sk.well(1024 if pic.quality == "final" else 512, {"inner": 2.1, "outer": 5.0, "hot": (0.80, 0.92, 1.0), "cool": (0.12, 0.38, 1.0)}, tilt=68, roll=24, seed=5)
    pic.sprite(well, place, 196, power=1.1)
    pic.lamp(place - (0, 0, 50), WELL, 5.0, 70, 24)
    for i in (1, 2, 3):
        p = ring.point(f"muzzle_{i}")[0]
        pic.dot(p, 42, np.array(CROWN) * 1.1)
        pic.lamp(p + turn @ np.array((0, 0, -20)), CROWN, 3.5, 26)
        pic.bolt(p, place + unit(p - place) * 34, 0.9, (0.55, 0.78, 1.0), 0.7, seed=i + 4, branches=3, depth=6)
    # The way of the ship: in, round the core, and out again twice as fast.
    path = curve([pic.at(0.16, 0.93, 170), pic.at(0.42, 0.82, 300), pic.at(0.655, 0.725, 400), pic.at(0.80, 0.56, 440), pic.at(0.735, 0.335, 400), pic.at(0.575, 0.265, 300), pic.at(0.455, 0.315, 190), pic.at(0.405, 0.345, 118)], 200)
    pic.ribbon(path, np.linspace(0.6, 1.0, 200), np.array(PULSE) * 5, sharp=2.4, fade=np.linspace(0.0, 1.0, 200) ** 1.4)
    pic.ribbon(path, np.linspace(5, 3.4, 200), np.array(PULSE) * 0.55, sharp=3.5, fade=np.linspace(0.0, 1.0, 200) ** 1.2)
    ship = path[-1]
    pic.model("player_vanguard", ship, turn=aim(path[-6], path[-1], 0) @ pose(0, 0, 0.7), engines=2.0, flame_length=1.2, scale=1.35)
    pic.lamp(ship + (3, 11, -5), FIRE, 2.0, 14)
    pic.lamp(ship + (9, 2, 3), WELL, 1.2, 14)
    for u, v, z in ((0.90, 0.16, 300), (0.95, 0.80, 330)):
        p = pic.at(u, v, z)
        pic.model("alien_interceptor", p, turn=aim(p, ship, 30), scale=2.0, strips=2, engines=1.6)
    pic.rocks(70, stone, pic.box((-0.1, 1.1), (-0.05, 1.05), (420, 1600)), (3, 46), 2.6, level=4, avoid=[(0.665, 0.49, 0.50), (0.42, 0.34, 0.16), (0.12, 0.2, 0.16)])
    pic.dust(200, z=(8, 120), size=(0.003, 0.009), colour=(1.0, 0.85, 0.65), power=0.8)
    pic.sky((40, 4, 0), 1.3, hole=hole(pic, 0.13, 0.20, 0.075, 80, -14))
    return dict(shade_left=0.25, bloom=0.42, haze=2600)


def _open_fingers():
    """Fingers of the crown anchor under strain: 1.62 about (inwards x direction of the finger)."""
    out = {}
    for n, place in ((1, (0, 125, 0)), (2, (108, -62, 0)), (3, (-108, -62, 0))):
        inwards = -unit(place)
        across = np.cross(inwards, (0, 0, 1))

        def turn(pivot, place=np.array(place, float), inwards=inwards, across=across):
            off = pivot - place
            way = across * (off @ across) + np.array((0, 0, 1.0)) * off[2]
            return about(np.cross(inwards, unit(way)), 1.62 * 0.62)

        out[f"finger_{n}_*"] = turn
    return out


@picture("10-5", fov=40, seed=105)
def eclipse(pic):
    """A sun with a black disc in front of it."""
    sun = unit((0.10, 0.35, 0.93))
    stone = null(pic, sun, 6.0, 0.8, look=(0, 0, 0), lamps=[((-0.7, 0.3, -0.7), (0.11, 0.10, 0.115), 45)])
    u, v, z = 0.635, 0.455, 600
    place = pic.at(u, v, z)
    turn = turned(191, -3, 5)
    lady = pic.model("boss_eclipse", place, turn=turn, strips=2.4, part_strips={"corona": 5.0, "channel_*": 0.0, "generator_*": 3.5}, engines=0.9, flames=0)
    eye = lady.point("muzzle_main")[0]
    pic.dot(eye, 34, np.array(CROWN) * 0.8)
    pic.dot(eye, 9, (12, 9, 5))
    radius = 158 / pic.span(z - 70)
    ring_at = lady.world((0, 0, 58))
    for wide, power in ((9, 2.4), (30, 0.8), (72, 0.32)):
        pic.ring(ring_at, 163, wide, np.array(CROWN) * power, normal=turn[:, 2])
    # The corona: long threads that stand on the rim.
    for _ in range(420):
        a = pic.rng.uniform(0, 2 * math.pi)
        k = pic.rng.random()
        out = turn[:, 0] * math.cos(a) + turn[:, 1] * math.sin(a)
        side = turn[:, 1] * math.cos(a) - turn[:, 0] * math.sin(a)
        long = 26 + 150 * k**3
        line = curve([ring_at + out * 160, ring_at + out * (160 + long * 0.5) + side * pic.rng.normal() * 9, ring_at + out * (160 + long) + side * pic.rng.normal() * 26], 14)
        pic.ribbon(line, np.linspace(1.6, 0.3, 14) * (1 + 1.6 * k), np.array((1.0, 0.62 + 0.2 * k, 0.28 + 0.2 * k)) * pic.rng.uniform(0.12, 0.85), sharp=3, fade=np.linspace(1, 0, 14) ** 1.3)
    for i in range(1, 7):
        p = lady.point(f"smoke_generator_{i}")[0]
        pic.dot(p, 34, np.array(CROWN) * 1.0)
        pic.lamp(p - (0, 0, 26), CROWN, 2.0, 26)
    ship = pic.at(0.405, 0.735, 150)
    pic.model("player_vanguard", ship, turn=aim(ship, place, -30), engines=1.6, flame_length=1.8)
    pic.lamp(ship + (4, 11, 2), CROWN, 2.4, 14)
    for uu, vv, zz, r, seed in ((0.05, 1.0, 190, 40, 2), (0.96, 1.0, 260, 48, 4), (0.10, 0.10, 520, 52, 1)):
        pic.rock(pic.at(uu, vv, zz), r, stone, seed, level=7)
    pic.rocks(80, stone, pic.box((-0.1, 1.1), (-0.05, 1.1), (420, 1700)), (3, 48), 2.6, level=4, avoid=[(u, v, 0.62), (0.40, 0.73, 0.13)])
    pic.dust(240, z=(10, 160), size=(0.003, 0.009), colour=(1.0, 0.85, 0.6), power=0.9)
    star = pic.star("yellow", *pic.shows(ring_at), radius * 0.93, (1.0, 0.70, 0.36), corona=2.9, gain=0.75, corona_gain=1.25)
    pic.sky((-10, 6, 0), 1.3, layers=[star])
    return dict(shade_left=0.2, bloom=0.42, streak=0.05)


# --- no end -----------------------------------------------------------------------------------


@picture("endless", fov=36, seed=110)
def endless(pic):
    """One ship, and everything it ever fought, on the way to the middle of the galaxy."""
    sun = unit((0.30, 0.55, 0.60))
    pic.sun(sun, (1.0, 0.86, 0.70), 4.0, 2)
    pic.surround(1.6, flat=(0.012, 0.014, 0.022), chapter=1, look=(-30, 0, 0), lamps=[((-0.7, 0.2, -0.7), (0.30, 0.40, 0.62), 45), ((0.3, 0.2, 0.9), (1.2, 0.8, 0.5), 25)])
    ship = pic.at(0.605, 0.60, 19.5)
    pic.model("player_vanguard", ship, turn=turned(212, -10, 24), engines=1.6, flame_length=0.9)
    pic.lamp(ship + (-7, 5, -7), (0.55, 0.70, 1.0), 0.9, 9)
    rng = pic.rng
    # The hunt behind it: two old acquaintances in the haze, and a swarm that comes out of the light.
    pic.model("boss_broodmother", pic.at(0.90, 0.285, 1900), (204, -4, -8), 1.0, strips=2.4, engines=1.5)
    pic.model("boss_eclipse", pic.at(0.345, 0.25, 2600), (170, 4, 0), 1.0, strips=2.6, engines=1.0, flames=0, hide=("channel_*",))
    kinds = ("alien_drone", "alien_interceptor", "alien_drone", "alien_ace", "alien_drone", "alien_blinker", "alien_drone", "alien_phantom", "alien_interceptor", "alien_lancer")
    middle = pic.at(0.625, 0.36, 2600)
    for i in range(130):
        k = rng.random() ** 0.6
        a = i * 2.399963 + k * 1.6
        z = 1500 * (1 - k) + 105 * k
        r = (30 + 105 * k) * (0.55 + 0.6 * rng.random())
        p = middle * (z / middle[2]) + np.array((math.cos(a) * r * 1.35, math.sin(a) * r * 0.62, 0))
        u, v = pic.shows(p)
        if math.hypot((u - 0.615) * 1.78, v - 0.60) < 0.30 or u < 0.2:
            continue
        kind = kinds[i % len(kinds)]
        pic.model(kind, p, turn=aim(p, ship + rng.normal(size=3) * 8, rng.uniform(-40, 40)), scale=2.6 if kind == "alien_drone" else 1.5, strips=1.8, engines=1.5, flame_length=1.4)
    for _ in range(12):
        p = pic.at(rng.uniform(0.36, 0.92), rng.uniform(0.22, 0.48), rng.uniform(110, 300))
        pic.shot(p, ship + rng.normal(size=3) * 7 - p, 9, 0.15, PLASMA)
    for u, v, z, r, seed in ((0.835, 0.40, 210, 7, 3), (0.445, 0.30, 260, 8, 7)):
        pic.explosion(pic.at(u, v, z), r, seed=seed, age=0.35, light=sun, sparks=50)
    pic.dust(420, z=(5, 60), size=(0.003, 0.012), way=(0.25, 0.12, 1), length=3.5, colour=(0.85, 0.9, 1.0), power=0.9)
    spiral = sk.galaxy(pic.lens, pic.work, (0.555, 0.265), 0.98, tilt=58, roll=-20, gain=1.6)
    pic.sky((180, 40, 0), 1.0, chapter=10, stars=1.6)
    pic.backdrop[..., :3] += np.nan_to_num(spiral[..., :3])
    return dict(shade_left=0.3, bloom=0.42, haze=1700, haze_gain=1.0, focus=19, blur=0.002)
