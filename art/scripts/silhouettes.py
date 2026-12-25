"""Draws the silhouettes of models side by side, at one scale, to check that they can be told apart.

    python3 art/scripts/silhouettes.py [--out .shots/silhouettes.png] [model ...]

Each row shows a model from behind, from the front, from the side, from above and in a turn, and
then as it is seen at 300 m on a 1080p screen (camera of the game, sizes of src/game/looks.ts),
enlarged three times. `--large` does the same for the large ones at 5 km. Needs Pillow and numpy, not Blender.
"""

import argparse
import json
import math
import os
import struct

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FLEET = ["alien_drone", "alien_interceptor", "alien_courier", "alien_phantom", "alien_bomber", "alien_minelayer", "alien_lancer", "alien_leech", "alien_stormcaller",
         "alien_blinker", "alien_ace", "alien_watcher", "alien_scavenger", "alien_husk", "boss_revenant"]  # fmt: skip
# Large machines and crystals, drawn with --large at a smaller scale and seen at 5 km
LARGE = ["alien_hauler", "alien_burning_glass", "alien_lightning_rod", "boss_prism_warden", "boss_tempest_gale", "boss_tempest_surge", "prism_mirror", "prism_echo", "prism_resonant"]
# Things of chapter 9 that stand on the ground: python3 art/scripts/silhouettes.py --scale 2.2 machines
MACHINES = ["alien_turret", "alien_projector", "alien_radar", "alien_siege_gun", "alien_anchor"]
# The Null Crown, chapter 10: python3 art/scripts/silhouettes.py --large --scale 0.28 court
COURT = ["boss_eclipse", "boss_eclipse_hulk", "alien_crown_anchor"]
# As drawn in the game, see SCALES in src/game/looks.ts
SCALES = {"alien_drone": 1.75, "alien_interceptor": 1.25, "alien_courier": 1.4}
VIEWS = (("behind", 0, 0), ("front", 180, 0), ("side", 90, 0), ("above", 0, 90), ("turning", 35, 25))
PIXELS_PER_METRE = 1080 / (2 * 300 * math.tan(1.02 / 2))  # at 300 m


def triangles(name):
    """All triangles of a model in game space (x right, y up, z forward)."""
    with open(os.path.join(ROOT, "assets", "models", name + ".glb"), "rb") as file:
        data = file.read()
    length = struct.unpack_from("<I", data, 12)[0]
    doc, blob = json.loads(data[20 : 20 + length]), data[28 + length :]
    out = []
    for node in doc["nodes"]:
        if "mesh" not in node:
            continue
        for primitive in doc["meshes"][node["mesh"]]["primitives"]:
            place, index = (doc["accessors"][i] for i in (primitive["attributes"]["POSITION"], primitive["indices"]))
            view = doc["bufferViews"][place["bufferView"]]
            points = np.frombuffer(blob, np.int16, place["count"] * 4, view["byteOffset"]).reshape(-1, 4)[:, :3] / 32767
            points = (points * node["scale"][0] + node["translation"]) * (-1, 1, 1)
            view = doc["bufferViews"][index["bufferView"]]
            kind = np.uint32 if index["componentType"] == 5125 else np.uint16
            tris = points[np.frombuffer(blob, kind, index["count"], view["byteOffset"]).reshape(-1, 3)]
            out.append(tris)
            for twin in doc["nodes"]:  # copies of this part, see Model.copy in shipkit
                extras = twin.get("extras", {})
                if extras.get("copyOf") == node["name"]:
                    x, y, z = node.get("extras", {}).get("pivot", node["translation"])
                    here, there = np.array([-x, y, z]), np.array(twin["translation"]) * (-1, 1, 1)
                    out.append((tris - here) @ turned(extras["turn"]).T + there)
    return np.concatenate(out)


def turned(q):
    """Rotation matrix of a quaternion [x, y, z, w]."""
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])  # fmt: skip


def shape(tris, yaw, pitch, scale, size, middle=True):
    """White silhouette on black. The camera looks along +z and is turned by yaw, then pitch."""
    a, b = math.radians(yaw), math.radians(pitch)
    x = tris[..., 0] * math.cos(a) - tris[..., 2] * math.sin(a)
    z = tris[..., 0] * math.sin(a) + tris[..., 2] * math.cos(a)
    y = tris[..., 1] * math.cos(b) + z * math.sin(b)
    if pitch == 90:  # from above: nose to the left
        x, y = -y, x
    if middle:
        x, y = x - (x.min() + x.max()) / 2, y - (y.min() + y.max()) / 2
    fine = 4
    px = np.stack([size[0] / 2 + x * scale, size[1] / 2 - y * scale], -1) * fine
    image = Image.new("L", (size[0] * fine, size[1] * fine))
    draw = ImageDraw.Draw(image)
    for t in px:
        draw.polygon([tuple(p) for p in t], fill=255)
    return image.resize(size, Image.Resampling.BOX)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("models", nargs="*", default=FLEET)
    parser.add_argument("--out", default=os.path.join(ROOT, ".shots", "silhouettes.png"))
    parser.add_argument("--large", action="store_true", help="large models, at 0.6 pixels per metre and 5 km")
    parser.add_argument("--scale", type=float, help="pixels per metre of the large views, default 7")
    options = parser.parse_args()
    scale, metres = (0.6, 5000) if options.large else (7.0, 300)
    scale = options.scale or scale
    if options.large and options.models is FLEET:
        options.models = LARGE
    if options.models == ["machines"]:
        options.models = MACHINES
    if options.models == ["court"]:
        options.models = COURT
    cell, label, far = (250, 170), 150, 110
    sheet = Image.new("L", (label + cell[0] * len(VIEWS) + far * 3, 24 + cell[1] * len(options.models)), 236)
    draw = ImageDraw.Draw(sheet)
    for i, (title, *_) in enumerate(VIEWS):
        draw.text((label + cell[0] * i + 100, 6), title, fill=60)
    draw.text((label + cell[0] * len(VIEWS) + 90, 6), f"turning at {metres} m, x3", fill=60)
    for row, name in enumerate(options.models):
        size = SCALES.get(name, 1)
        tris = triangles(name) * size
        top = 24 + row * cell[1]
        length = np.ptp(tris.reshape(-1, 3), axis=0)
        draw.text((10, top + 70), f"{name}\n{length[2]:.0f} x {length[0]:.0f} x {length[1]:.0f} m" + (f"\n(x{size})" if size != 1 else ""), fill=20)
        for i, (_, yaw, pitch) in enumerate(VIEWS):
            mask = shape(tris, yaw, pitch, scale, cell)
            sheet.paste(20, (label + cell[0] * i, top), mask)
        small = shape(tris, 35, 25, PIXELS_PER_METRE * 300 / metres, (far, cell[1] // 3))
        sheet.paste(20, (label + cell[0] * len(VIEWS), top), small.resize((far * 3, cell[1] // 3 * 3), Image.Resampling.NEAREST))
        draw.line([(0, top), (sheet.width, top)], fill=190)
    os.makedirs(os.path.dirname(os.path.abspath(options.out)), exist_ok=True)
    sheet.save(options.out)
    print(options.out, sheet.size)


if __name__ == "__main__":
    main()
