"""Paints the pictures of the missions and the bosses: `pictures.py` runs it.

A picture is a scene seen from a camera that never moves. Everything is placed by where it shows:
`pic.at(0.65, 0.5, 40)` is the point at 65 percent of the width and half the height, 40 m away.
The space is that of the game: x right, y up, z into the picture, metres. A ship with a heading of
0 flies away from the eye, 90 to the right, 180 towards it.

    Picture     camera, light, models, rocks, sprites, streaks of light, the render and its finish
    paints      the liveries of src/view/materials/paints.ts as Cycles materials (hullShader.ts)
    skykit      sky, planets, explosions and clouds, painted by shaders and laid behind or into it

The sky is not in the scene: Cycles renders what is near on a transparent film, and `finish` lays it
over the sky, adds haze, bloom and grading, and writes the file.
"""

import json
import math
import os
import re
import struct
import time

import bpy
import numpy as np
import skykit as sk
from mathutils import Matrix, Vector
from skykit import ROOT, turned, unit

TO_BLENDER = np.array([[-1.0, 0, 0], [0, 0, -1], [0, 1, 0]])
TEXTURES = os.path.join(ROOT, "assets", "textures", "hull")
# Size of the small pictures in the list of a chapter.
THUMB = (384, 216)


def blender(p):
    return tuple(TO_BLENDER @ np.asarray(p, float))


def pose(yaw=0.0, pitch=0.0, roll=0.0):
    """Quaternion.RotationYawPitchRoll of the game as a matrix, angles in radians."""
    cy, sy, cp, sp, cr, sr = (f(a) for a in (yaw, pitch, roll) for f in (math.cos, math.sin))
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return ry @ rx @ rz


def aim(start, end, roll=0.0):
    """How something stands at `start` that looks at `end`, for `turn` of `Picture.model`."""
    x, y, z = unit(np.asarray(end, float) - np.asarray(start, float))
    return turned(math.degrees(math.atan2(x, z)), math.degrees(math.asin(y)), roll)


def about(axis, angle):
    """Turn about an axis, as Quaternion.RotationAxis does it."""
    x, y, z = unit(axis)
    c, s = math.cos(angle), math.sin(angle)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) * c + s * k + (1 - c) * np.outer((x, y, z), (x, y, z))


# --- materials ------------------------------------------------------------------------------


class V:
    """A socket that can be calculated with."""

    def __init__(self, tree, socket):
        self.tree, self.socket = tree, socket

    def _math(self, op, *others):
        return self.tree.math(op, self, *others)

    def __add__(self, o): return self._math("ADD", o)
    def __radd__(self, o): return self._math("ADD", o)
    def __sub__(self, o): return self._math("SUBTRACT", o)
    def __rsub__(self, o): return self.tree.math("SUBTRACT", o, self)
    def __mul__(self, o): return self._math("MULTIPLY", o)
    def __rmul__(self, o): return self._math("MULTIPLY", o)
    def __truediv__(self, o): return self._math("DIVIDE", o)
    def __pow__(self, o): return self._math("POWER", o)
    def max(self, o): return self._math("MAXIMUM", o)
    def min(self, o): return self._math("MINIMUM", o)
    def abs(self): return self._math("ABSOLUTE")
    def sin(self): return self._math("SINE")
    def fract(self): return self._math("FRACT")
    def floor(self): return self._math("FLOOR")
    def sqrt(self): return self._math("SQRT")
    def clamp(self): return self.max(0.0).min(1.0)


class Tree:
    """Builds the nodes of a material."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.nodes, self.links = self.material.node_tree.nodes, self.material.node_tree.links
        self.nodes.clear()
        self.output = self.nodes.new("ShaderNodeOutputMaterial")

    def put(self, socket, value):
        if isinstance(value, V):
            self.links.new(value.socket, socket)
        elif value is not None:
            if hasattr(socket.default_value, "__len__") and not hasattr(value, "__len__"):
                value = (value,) * len(socket.default_value)
            elif hasattr(socket.default_value, "__len__") and len(socket.default_value) == 4 and len(value) == 3:
                value = (*value, 1.0)
            socket.default_value = value

    def node(self, kind, out=0, inputs=None, **props):
        n = self.nodes.new(kind)
        for key, value in props.items():
            setattr(n, key, value)
        for key, value in (inputs or {}).items():
            self.put(n.inputs[key], value)
        return n if out is None else V(self, n.outputs[out])

    def math(self, op, *values):
        return self.node("ShaderNodeMath", operation=op, inputs=dict(enumerate(values)))

    def smooth(self, low, high, x):
        return self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP",
                         inputs={"Value": x, "From Min": low, "From Max": high})  # fmt: skip

    def mix(self, a, b, share):
        n = self.nodes.new("ShaderNodeMix")
        n.data_type = "RGBA"
        self.put(n.inputs[0], share)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return V(self, n.outputs[2])

    def lerp(self, a, b, share):
        return self.node("ShaderNodeMix", inputs={0: share, 2: a, 3: b})

    def times(self, colour, factor):
        """Colour times a number."""
        return self.node("ShaderNodeVectorMath", operation="SCALE", inputs={0: colour, "Scale": factor})

    def tint(self, a, b):
        return self.node("ShaderNodeVectorMath", operation="MULTIPLY", inputs={0: a, 1: b})

    def plus(self, a, b):
        return self.node("ShaderNodeVectorMath", operation="ADD", inputs={0: a, 1: b})

    def split(self, colour):
        n = self.node("ShaderNodeSeparateColor", None, {0: colour})
        return [V(self, o) for o in n.outputs]

    def join(self, x, y, z):
        return self.node("ShaderNodeCombineXYZ", inputs={0: x, 1: y, 2: z})

    def attribute(self, name, kind="GEOMETRY", out="Fac"):
        return self.node("ShaderNodeAttribute", out, attribute_name=name, attribute_type=kind)

    def noise(self, at, scale, detail=4.0, rough=0.5, out=0, distortion=0.0):
        """0 to 1, mostly around a half."""
        return self.node("ShaderNodeTexNoise", out, {"Vector": at, "Scale": scale, "Detail": detail, "Roughness": rough,
                                                     "Distortion": distortion})  # fmt: skip

    def bump(self, height, strength=0.5, distance=1.0, normal=None):
        return self.node("ShaderNodeBump", inputs={"Height": height, "Strength": strength, "Distance": distance, "Normal": normal})

    def image(self, image, at, out=0, **props):
        return self.node("ShaderNodeTexImage", out, {0: at}, image=image, **props)

    def surface(self, colour=(0.5, 0.5, 0.5), metal=0.0, rough=0.5, normal=None, coat=0.0, glow=None, glow_strength=1.0, alpha=None, **more):
        inputs = {"Base Color": colour, "Metallic": metal, "Roughness": rough, "Normal": normal, "Coat Weight": coat,
                  "Coat Roughness": 0.12, "Coat Normal": normal, "Emission Strength": glow_strength if glow is not None else 0.0,
                  "Emission Color": glow, "Alpha": alpha, **more}  # fmt: skip
        n = self.node("ShaderNodeBsdfPrincipled", None, {k: v for k, v in inputs.items() if v is not None})
        self.links.new(n.outputs[0], self.output.inputs[0])
        return self.material


def data_image(name, folder=TEXTURES):
    image = bpy.data.images.get(name) or bpy.data.images.load(os.path.join(folder, name))
    image.colorspace_settings.name = "Non-Color"
    return image


_paints = {}


def paint(name):
    """A livery of paints.ts over the default one of HullMaterial.ts."""
    if not _paints:
        with open(os.path.join(ROOT, "src", "view", "materials", "HullMaterial.ts"), encoding="utf-8") as f:
            text = f.read()
        block = text[text.index("DEFAULT_PAINT") :]
        _paints["default"] = _paint_block(block[block.index("{") : block.index("};") + 1])
        with open(os.path.join(ROOT, "src", "view", "materials", "paints.ts"), encoding="utf-8") as f:
            text = f.read()
        for found in re.finditer(r"^  (\w+): (\{\}|\{[^\n]*\},$|\{\n.*?\n  \})", text, re.S | re.M):
            _paints[found[1]] = {**_paints["default"], **_paint_block(found[2])}
    return _paints[name]


def _paint_block(text):
    text = re.sub(r"/\*.*?\*/|//[^\n]*", "", text, flags=re.S)
    out = {}
    for key, value in re.findall(r"(\w+): (new Color3\([^)]*\)|[\d.]+)", text):
        out[key] = tuple(float(x) for x in value[11:-1].split(",")) if value.startswith("new") else float(value)
    return out


def custom_paint(name, base, **changes):
    paint(base)
    _paints[name] = {**_paints[base], **changes}
    return name


(BARE, PRIMARY, SECONDARY, MACHINERY, ACCENT, RUBBER, HOT, DECAL_LIGHT, DECAL_DARK, SHELL, SINEW, LENS, FOIL, DECAL_ACCENT, HORN) = range(15)
_hulls = {}


def hull_material(livery, code, is_light):
    """The part of HULL_FRAGMENT_SURFACE that draws one surface code, as nodes."""
    key = (livery, code, is_light)
    if key in _hulls:
        return _hulls[key]
    look = paint(livery)
    t = Tree(f"{livery}:{'light' if is_light else 'code'}{code}")
    mask = t.node("ShaderNodeAttribute", None, attribute_name="mask")
    occlusion, edge, packed = t.split(V(t, mask.outputs["Color"]))
    power = V(t, mask.outputs["Alpha"])
    tone = (packed * 255.0 - code * 16.0) / 15.0
    damage = t.attribute("damage", "OBJECT")
    seed = t.attribute("seed", "OBJECT")
    strips = t.attribute("strips", "OBJECT") * look["stripIntensity"]
    place = t.node("ShaderNodeTexCoord", "Object")
    position = t.node("ShaderNodeVectorMath", operation="SCALE", inputs={0: place, "Scale": 1 / look["detailScale"]})
    shifted = t.plus(position, t.join(seed * 31.7, seed * 17.3, seed * 23.9))
    glass = t.node("ShaderNodeLayerWeight", "Facing", {"Blend": 0.5})

    if is_light:
        if code == 0:
            colour, level = look["strip"], strips
        elif code == 1:
            colour, level = look["engine"], t.attribute("engines", "OBJECT") * look["engineIntensity"]
        elif code == 2:
            colour, level = look["lamp"], look["lampIntensity"]
        elif code == 3:
            colour, level = look["signal"], look["signalIntensity"]
        else:
            # The heart: threads of fire in a dark membrane.
            swirl = t.noise(position, 1.7, 5.0)
            thread = t.noise(t.plus(t.times(position, 2.3), t.times(t.noise(position, 1.4, 3.0, out=1), 1.6)), 1.0, 5.0)
            fire = t.smooth(0.10, 0.0, (thread - 0.5).abs())
            level = strips * (swirl * swirl * 0.22 + fire * 0.62 + 0.04) * (1.35 - glass)
            colour = t.mix(look["strip"], (1.0, 0.72, 0.9), fire * fire * 0.6)
        if code == 1:
            hot = tuple(c * 0.75 + 0.45 * sum(look["engine"]) for c in look["engine"])
            colour = t.mix(tuple(c * 0.55 for c in look["engine"]), hot, power * power)
        level = power * level
        if code != 1:
            level = level * (1.0 - t.smooth(0.45, 0.9, damage))
        _hulls[key] = t.surface((0.015, 0.015, 0.015), rough=0.22, glow=colour, glow_strength=level)
        t.material.cycles.emission_sampling = "NONE"
        return _hulls[key]

    uv_raw = t.node("ShaderNodeUVMap", uv_map="uv")
    if code in (DECAL_LIGHT, DECAL_DARK, DECAL_ACCENT):
        # The models store the coordinates of lettering enlarged 16 times.
        at = t.node("ShaderNodeVectorMath", operation="SCALE", inputs={0: uv_raw, "Scale": 1 / 16})
        sheet = t.split(t.image(data_image("hull_decals.webp"), at))[0]
        colour = {DECAL_LIGHT: (0.72, 0.72, 0.69), DECAL_DARK: look["marking"], DECAL_ACCENT: look["accent"]}[code]
        chip = t.smooth(0.52, 0.62, t.noise(position, 26.0, 5.0) + damage * 0.3)
        _hulls[key] = t.surface(colour, rough=0.48, coat=0.3, alpha=t.smooth(0.35, 0.65, sheet * (1.0 - chip)))
        return _hulls[key]

    uv = t.node("ShaderNodeVectorMath", operation="SCALE", inputs={0: uv_raw, "Scale": 1 / look["detailScale"]})

    def sample(name, scale, shift=0.0):
        at = t.node("ShaderNodeVectorMath", operation="MULTIPLY_ADD", inputs={0: uv, 1: (scale,) * 3, 2: (shift,) * 3})
        return t.split(t.image(data_image(name), at))

    scratches, grain_raw, soft = sample("hull_detail.webp", 0.78)
    grain = grain_raw - 0.5
    metal, rough, coat, wear_amount, grime_amount = 0.0, 0.5, 0.0, 1.0, 1.0
    slope, cavity, glow = None, 1.0, None
    alien = code in (SHELL, SINEW, HORN)
    if alien:
        nx, ny, cavity = sample("hull_alien_normal.webp", 0.3)
        depth = 0.62 + (0.34 - 0.62) * min(max((look["detailScale"] - 1) / 5, 0), 1)
        slope = depth * (0.55 if code == HORN else 1.0)
        wear_amount = grime_amount = 0.0
        if code == SHELL:
            base = t.times(look["shell"], (tone * 0.9 + 0.55) * (cavity * 0.75 + 0.25))
            metal, rough, coat = 0.8, soft * 0.26 + grain * 0.12 + 0.27, 0.5
            # Beetle shell: teal seen straight on, violet towards the edges, a warm rim at the end.
            facing = 1.0 - glass
            shift = (facing + (t.noise(position, 0.7, 2.0) - 0.5) * 0.7 + (tone - 0.5) * 0.3).clamp()
            film = t.mix((0.26, 0.07, 0.50), (0.025, 0.13, 0.19), t.smooth(0.25, 0.85, shift))
            film = t.plus(film, t.times((0.42, 0.16, 0.20), glass**4.0))
            base = t.mix(base, t.times(film, cavity * 0.7 + 0.3), 0.6)
        elif code == HORN:
            cavity = cavity * 0.45 + 0.55
            base = t.times((0.175, 0.150, 0.185), (tone * 0.8 + 0.55) * (cavity * 0.5 + 0.5) * (grain_raw * 0.6 + 0.7))
            metal, rough, coat = 0.12, soft * 0.22 + grain * 0.1 + 0.40, 0.35
        else:
            base = t.times(tuple(a * b for a, b in zip(look["shell"], (1.25, 0.55, 0.75))), cavity * 0.63 + 0.12)
            metal, rough, coat = 0.1, grain * 0.2 + 0.46, 0.8
        skin = {SHELL: (0.17, 0.15, 0.22), HORN: (0.34, 0.31, 0.33), SINEW: (0.36, 0.20, 0.26)}[code]
        spill = t.times(tuple(a * b * 1.2 for a, b in zip(look["strip"], skin)),
                        strips * edge * edge * (cavity * 0.65 + 0.35) * (occlusion * 0.88 + 0.12))  # fmt: skip
        awake = t.smooth(0.48, 0.66, t.noise(position, 0.9, 2.0))
        vein = t.smooth(0.27, 0.12, cavity) * awake * (0.0 if code == HORN else 1.0)
        glow = t.plus(spill, t.times(look["strip"], strips * vein * 0.10 * look["veins"]))
    elif code == MACHINERY:
        nx, ny, cavity = sample("hull_machinery_normal.webp", 0.39)
        slope, metal, rough, grime_amount, wear_amount = 1.0, 0.9, soft * 0.25 + 0.42, 0.8, 0.6
        cells = t.node("ShaderNodeTexWhiteNoise", 0, {0: t.node("ShaderNodeVectorMath", operation="FLOOR", inputs={
            0: t.node("ShaderNodeVectorMath", operation="SCALE", inputs={0: uv, "Scale": 5.1})})})  # fmt: skip
        base = t.times((0.21, 0.215, 0.225), cells * 0.6 + 0.55)
    else:
        nx, ny, groove = sample("hull_panels_normal.webp", 0.125)
        shade_raw, dirt_map, rough_map = sample("hull_panels_mask.webp", 0.125)
        lines = {HOT: 0.35, RUBBER: 0.0, LENS: 0.0}.get(code, 1.0)
        slope = lines
        cavity = groove * lines + (1.0 - lines)
        shade = (shade_raw - 0.5) * (0.26 * lines) + (tone - 0.5) * 0.26 + 1.0
        if code == BARE:
            base, metal, wear_amount = t.times((0.52, 0.515, 0.50), shade), 1.0, 0.3
            rough = grain * 0.28 + (rough_map - 0.5) * 0.16 + 0.34
        elif code in (PRIMARY, SECONDARY, ACCENT):
            colour = {PRIMARY: look["primary"], SECONDARY: look["secondary"], ACCENT: look["accent"]}[code]
            base, metal, coat = t.times(colour, shade), 0.0 if code == ACCENT else look["paintMetallic"], 0.8
            rough = (rough_map - 0.5) * 0.20 + grain * 0.10 + 0.47
        elif code == HOT:
            heat = (tone * 0.8 + (soft - 0.5) * 0.7 + 0.18).clamp()
            burnt = t.mix((0.40, 0.25, 0.15), (0.20, 0.21, 0.33), t.smooth(0.35, 0.85, heat))
            base = t.mix((0.36, 0.32, 0.28), burnt, t.smooth(0.1, 0.5, heat))
            metal, rough, wear_amount = 1.0, grain * 0.35 + 0.36, 0.4
        elif code == LENS:
            base, rough, coat, wear_amount, grime_amount = t.times((0.012, 0.016, 0.022), 1.0), 0.05, 1.0, 0.0, 0.0
        elif code == FOIL:
            base, metal, rough, wear_amount = t.times((0.83, 0.52, 0.20), shade), 1.0, soft * 0.2 + 0.30, 0.0
        else:
            base, rough, wear_amount = t.times((0.022, 0.023, 0.026), 1.0), grain * 0.2 + 0.62, 0.25
        dirt = (dirt_map * 0.85 + (1.0 - occlusion) * 0.55).clamp() * (look["grime"] * grime_amount * lines)
        base = t.mix(base, t.plus(t.tint(base, (0.36, 0.33, 0.30)), (0.006, 0.005, 0.004)), dirt * 0.75)
        rough = t.lerp(rough, 0.78, dirt * 0.6)
        coat = (1.0 - dirt * 0.8) * coat
    if isinstance(cavity, V):
        base = t.times(base, cavity * 0.58 + 0.42)
    if wear_amount:
        gap = t.smooth(0.9, 0.35, cavity) if isinstance(cavity, V) else 0.0
        patches = sample("hull_detail.webp", 0.11, 0.37)[2]
        worn = t.smooth(0.60, 0.70, edge * 0.34 + gap * 0.05 + (soft - 0.5) * 0.55 + (patches - 0.5) * 0.75 + look["wear"] * 0.32 + 0.02)
        worn = worn * t.smooth(0.02, 0.3, edge + gap * 0.25)
        worn = (worn.max(t.smooth(0.45, 0.9, scratches) * (damage + 0.25) * look["wear"]) * wear_amount).clamp()
        base = t.mix(base, (0.36, 0.355, 0.345), worn)
        metal, rough = t.lerp(metal, 1.0, worn), t.lerp(rough, grain_raw * 0.2 + 0.42, worn)
        coat = (1.0 - worn) * coat

    # Damage: soot in patches, bare gouges, and holes with glowing rims.
    zone, fine = t.noise(shifted, 0.62, 2.0), t.noise(shifted, 4.3, 6.0)
    broad = t.noise(shifted, 1.35, 5.0, 0.62)
    reach = damage * 0.62 + (zone - 0.5) * 0.9
    burn = t.smooth(0.34, 0.12, broad * 0.8 + fine * 0.25 - reach) * t.smooth(0.0, 0.08, damage)
    hole = t.smooth(0.345, 0.335, broad * 0.75 + fine * 0.25 - (damage - 0.45) * 0.42 - (zone - 0.5) * 0.25) * t.smooth(0.42, 0.46, damage)
    rim = t.smooth(0.385, 0.340, broad * 0.75 + fine * 0.25 - (damage - 0.45) * 0.42 - (zone - 0.5) * 0.25) * t.smooth(0.42, 0.5, damage)
    base = t.mix(base, t.plus(t.times(base, 0.06), (0.012, 0.011, 0.010)), burn * 0.92)
    rough = t.lerp(rough, 0.86, burn)
    metal = t.lerp(metal, 0.15, burn)
    ember = t.times(t.mix((0.9, 0.12, 0.01), (1.0, 0.42, 0.08), rim), rim**3.0 * 7.0 * t.smooth(0.46, 0.6, t.noise(shifted, 2.7, 2.0)) * t.attribute("embers", "OBJECT"))
    glow = ember if glow is None else t.plus(glow, ember)

    x, y = (nx * 2.0 - 1.0) * slope, (ny * 2.0 - 1.0) * slope
    z = (1.0 - x * x - y * y).max(0.05).sqrt()
    normal = t.node("ShaderNodeNormalMap", uv_map="uv", inputs={"Color": t.join(x * 0.5 + 0.5, y * 0.5 + 0.5, z * 0.5 + 0.5)})
    material = t.surface(base, metal, rough, normal, coat, glow, 1.0, None if code == MACHINERY else 1.0 - hole)
    material.cycles.emission_sampling = "NONE"
    _hulls[key] = material
    return material


def glass_material():
    if "glass" not in _hulls:
        t = Tree("canopy")
        _hulls["glass"] = t.surface((0.006, 0.010, 0.013), rough=0.04, coat=0.6, alpha=0.8, **{"IOR": 1.85})
    return _hulls["glass"]


# --- models ---------------------------------------------------------------------------------

_library_paints = {}
_models = {}


def model_paint(name):
    """The livery a model wears in the game, from ModelLibrary.ts."""
    if not _library_paints:
        with open(os.path.join(ROOT, "src", "view", "ModelLibrary.ts"), encoding="utf-8") as f:
            _library_paints.update(re.findall(r"^  (\w+): \{ url: \w+, paint: '(\w+)' \}", f.read(), re.M))
    return _library_paints.get(name, "player")


def _pivots(name):
    """Where each part turns, in game space, as ModelLibrary reads it from the .glb."""
    with open(os.path.join(ROOT, "assets", "models", name + ".glb"), "rb") as f:
        data = f.read(12 + 8)
        length = struct.unpack_from("<I", data, 12)[0]
        nodes = json.loads(f.read(length))["nodes"]
    out = {}
    for node in nodes[1:]:
        p = node.get("extras", {}).get("pivot") or node.get("translation", (0, 0, 0))
        out[node["name"]] = np.array([-p[0], p[1], p[2]])
    return out


def _exported_mesh(name, part, least):
    """A part as shipkit wrote it to the .glb, or None when that has no more than `least` faces."""
    with open(os.path.join(ROOT, "assets", "models", name + ".glb"), "rb") as f:
        data = f.read()
    length = struct.unpack_from("<I", data, 12)[0]
    document = json.loads(data[20 : 20 + length])
    node = next((n for n in document["nodes"] if n["name"] == part and "mesh" in n), None)
    if node is None:
        return None
    primitive = next(p for p in document["meshes"][node["mesh"]]["primitives"] if p["material"] == 0)

    def read(index, kind, columns):
        accessor = document["accessors"][index]
        view = document["bufferViews"][accessor["bufferView"]]
        size = np.dtype(kind).itemsize * columns
        stride = view.get("byteStride", size)
        raw = np.frombuffer(data, np.uint8, stride * accessor["count"], 28 + length + view["byteOffset"]).reshape(-1, stride)
        return raw[:, :size].copy().view(kind).reshape(-1, columns)

    wide = document["accessors"][primitive["indices"]]["componentType"] == 5125
    tris = read(primitive["indices"], np.uint32 if wide else np.uint16, 1).reshape(-1, 3).astype(np.int64)
    if len(tris) <= least:
        return None
    given = primitive["attributes"]
    mirror, to_blender = np.array([-1, 1, 1]), TO_BLENDER.T
    position = (read(given["POSITION"], np.int16, 3) / 32767 * node["scale"][0] + node["translation"]) * mirror @ to_blender
    normal = read(given["NORMAL"], np.int8, 3) / 127 * mirror @ to_blender
    # Vertices stand once for each normal and chart: joined, the surface is closed again.
    _, first, joined = np.unique(np.round(position, 5), axis=0, return_index=True, return_inverse=True)
    joined = joined.reshape(-1)
    # Rounded to 16 bits, slivers fall together: Blender crashes over a face with two equal corners.
    a, b, c = joined[tris].T
    tris = tris[(a != b) & (b != c) & (c != a)]
    mesh = bpy.data.meshes.new(part)
    mesh.from_pydata(position[first].tolist(), [], joined[tris].tolist())
    corner = tris.reshape(-1)
    mesh.uv_layers.new(name="uv").data.foreach_set("uv", (read(given["TEXCOORD_0"], np.int16, 2)[corner] / 32767 * node["extras"]["uvScale"]).astype(np.float32).reshape(-1))
    mask = mesh.color_attributes.new("mask", "FLOAT_COLOR", "CORNER")
    mask.data.foreach_set("color", (read(given["COLOR_0"], np.uint8, 4)[corner] / 255).astype(np.float32).reshape(-1))
    mesh.normals_split_custom_set(normal[corner].tolist())
    return mesh


class Source:
    """A model from art/blender, once in memory."""

    def __init__(self, name):
        with bpy.data.libraries.load(os.path.join(ROOT, "art", "blender", name + ".blend")) as (there, here):
            here.objects = list(there.objects)
        self.name = name
        self.objects = [o for o in here.objects if o is not None]
        self.pivots = _pivots(name)
        self.meshes = {}
        # The .blend of a boss holds her shape before the export divided its faces: the picture takes
        # those of the game.
        fine = {}
        for obj in self.objects:
            if obj.type == "MESH" and not obj.name.split(".")[0].endswith("_glass"):
                key = obj.data.name
                if key not in fine:
                    fine[key] = _exported_mesh(name, key.split(".")[0], len(obj.data.polygons))
                if fine[key]:
                    obj.data = fine[key]

    def mesh(self, obj, livery):
        """The mesh of a part with one material per surface code."""
        key = (obj.data.name, livery)
        if key in self.meshes:
            return self.meshes[key]
        mesh = obj.data.copy()
        if obj.name.split(".")[0].endswith("_glass"):
            mesh.materials.clear()
            mesh.materials.append(glass_material())
        else:
            dress(mesh, livery)
        self.meshes[key] = mesh
        return mesh


def dress(mesh, livery):
    """Gives every face the material of its surface code, which the models keep in their vertex colours."""
    mesh.materials.clear()
    mask = np.empty(len(mesh.loops) * 4, np.float32)
    mesh.color_attributes["mask"].data.foreach_get("color", mask)
    first = np.empty(len(mesh.polygons), np.int32)
    mesh.polygons.foreach_get("loop_start", first)
    corner = mask.reshape(-1, 4)
    packed = np.round(corner[first, 2] * 255).astype(int) // 16
    lit = np.maximum.reduce([corner[first + i, 3] for i in range(3)]) > 0.02
    kinds = packed + np.where(lit, 100, 0)
    slots = np.zeros(len(kinds), np.int32)
    for slot, kind in enumerate(np.unique(kinds)):
        mesh.materials.append(hull_material(livery, int(kind % 100), bool(kind >= 100)))
        slots[kinds == kind] = slot
    mesh.polygons.foreach_set("material_index", slots)


def _matrix(turn, place, scale=1.0):
    m = np.eye(4)
    m[:3, :3] = TO_BLENDER @ turn @ TO_BLENDER.T * scale
    m[:3, 3] = blender(place)
    return m


class Ship:
    """A copy of a model in the picture."""

    def __init__(self, name, place, turn, scale):
        self.name, self.place, self.turn, self.scale = name, np.asarray(place, float), turn, scale
        self.points = {}
        self.objects = {}

    def world(self, p):
        """From the space of the model to that of the picture."""
        return self.place + self.turn @ (np.asarray(p, float) * self.scale)

    def posed(self, name, part, turn):
        """Where a point goes, and where it looks, when the part it sits on is turned about its pivot."""
        pivot = _models[self.name].pivots[part]
        p, outward, _ = self.points[name]
        return self.world(pivot + turn @ (p - pivot)), self.turn @ turn @ outward

    def point(self, name):
        """Place, outward direction and radius of an attachment point."""
        p, outward, radius = self.points[name]
        return self.world(p), self.turn @ outward, radius * self.scale


# --- shapes that the game grows by code -----------------------------------------------------


def _noise3(p, seed=0):
    """Gradient noise from about -0.8 to 0.8 for an array of points."""
    cell = np.floor(p).astype(np.int64)
    f = p - cell
    u = f * f * f * (f * (f * 6 - 15) + 10)
    total = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                c = cell + (dx, dy, dz)
                h = (c[:, 0] * 73856093) ^ (c[:, 1] * 19349663) ^ (c[:, 2] * 83492791) ^ (seed * 2654435761)
                h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
                h = h ^ (h >> 16)
                g = np.stack([(h & 1023) / 511.5 - 1, ((h >> 10) & 1023) / 511.5 - 1, ((h >> 20) & 1023) / 511.5 - 1], 1)
                w = np.where(dx, u[:, 0], 1 - u[:, 0]) * np.where(dy, u[:, 1], 1 - u[:, 1]) * np.where(dz, u[:, 2], 1 - u[:, 2])
                total = total + w * np.sum(g * (f - (dx, dy, dz)), 1)
    return total


def fbm(p, octaves=4, seed=0):
    total, size = 0, 0.5
    for i in range(octaves):
        total = total + size * _noise3(p + 7.31 * i, seed + i)
        p, size = p * 2.03, size * 0.5
    return total * 1.35


_sphere = {}


def ball_points(level):
    """Directions and triangles of a subdivided icosahedron."""
    if level not in _sphere:
        import bmesh

        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1.0)
        points = np.array([v.co[:] for v in bm.verts])
        faces = np.array([[v.index for v in f.verts] for f in bm.faces])
        bm.free()
        _sphere[level] = points / np.linalg.norm(points, axis=1, keepdims=True), faces
    return _sphere[level]


def make_mesh(name, points, faces, material, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.asarray(points) @ TO_BLENDER.T, [], np.asarray(faces).tolist() if isinstance(faces, np.ndarray) else faces)
    mesh.materials.append(material)
    if smooth:
        mesh.shade_smooth()
    return mesh


def rock_shape(seed, level=6, ice=False):
    """createRock and createIceBlock of rockShapes.ts: fracture planes, lumps, craters, grit."""
    rng = np.random.default_rng(seed + (500 if ice else 0))
    d, faces = ball_points(level)
    sharp = rng.random() if not ice else 1.0
    normals = []
    for _ in range(rng.integers(8, 13) if ice else rng.integers(9, 17)):
        tries = rng.normal(size=(6, 3))
        tries /= np.linalg.norm(tries, axis=1, keepdims=True)
        near = np.max(tries @ np.array(normals).T, axis=1) if normals else np.zeros(6)
        normals.append(tries[np.argmin(near)])
    blend = 0.012 if ice else 0.008 + 0.08 * (1 - sharp)
    r = np.full(len(d), 1.16)
    for n in normals:
        cosine = d @ n
        reach = np.where(cosine > 0.3, rng.uniform(0.78, 1.04) / np.maximum(cosine, 0.3), 9)
        h = np.maximum(blend - np.abs(r - reach), 0) / blend
        r = np.minimum(r, reach) - h * h * blend * 0.25
    if ice:
        r += 0.035 * fbm(d * 3, 3, seed) + 0.012 * _noise3(d * 11, seed) + 0.006 * fbm(d * 30, 3, seed)
    else:
        lump = rng.uniform(0.1, 0.3) * (1.15 - sharp * 0.75)
        r += lump * fbm(d * 1.25 + seed, 3, seed)
        r += 0.05 * (1 - np.abs(_noise3(d * 2.7, seed + 9)) * 3)
        fold = 1 - np.abs(_noise3(d * 6.1, seed + 19)) * 3
        r += 0.02 * fold * np.abs(fold) + 0.06 * fbm(d * 6.4, 5, seed + 29)
        for _ in range(rng.integers(4, 14)):
            way = unit(rng.normal(size=3))
            size = 0.1 + 0.42 * rng.random() ** 2.2
            x = np.linalg.norm(d - way, axis=1) / size
            r += size * rng.uniform(0.2, 0.36) * (1.15 - sharp * 0.7) * (np.where(x < 1, x * x - 1, 0) + 0.32 * np.exp(-((x - 1) ** 2) * 14)) * (x < 1.9)
    r *= min(1.1 / r.max(), 0.95 / r.mean())
    return d * r[:, None], faces


def tube(path, radii, sides=24, rough=0.0, seed=0, rings=0.0, caps=True, squash=None):
    """A limb along a curve: points (n, 3) and radii (n)."""
    path, radii = np.asarray(path, float), np.asarray(radii, float)
    tangent = np.gradient(path, axis=0)
    tangent /= np.maximum(np.linalg.norm(tangent, axis=1, keepdims=True), 1e-9)
    side = np.cross(tangent[0], (0, 1, 0) if abs(tangent[0][1]) < 0.9 else (1, 0, 0))
    out = []
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    length = 0.0
    for i, (p, tan, r) in enumerate(zip(path, tangent, radii)):
        side = unit(side - tan * np.dot(side, tan))
        up = np.cross(tan, side)
        if i:
            length += np.linalg.norm(p - path[i - 1])
        ring = np.cos(angle)[:, None] * side + np.sin(angle)[:, None] * up * (squash or 1.0)
        out.append((p, ring, r, length))
    points = np.concatenate([p + ring * r for p, ring, r, _ in out])
    if rough or rings:
        ways = np.concatenate([ring for _, ring, _, _ in out])
        size = np.repeat([r for _, _, r, _ in out], sides)
        along = np.repeat([l for *_, l in out], sides)
        mean = max(np.mean(radii), 1e-6)
        points = points + ways * (size * (rough * fbm(points / mean * 0.9, 4, seed) + rings * np.abs(np.sin(along / mean * 2.6)) ** 0.6))[:, None]
    n = len(path)
    faces = [[a * sides + i, a * sides + (i + 1) % sides, (a + 1) * sides + (i + 1) % sides, (a + 1) * sides + i] for a in range(n - 1) for i in range(sides)]
    if caps:
        faces += [list(range(sides))[::-1], [(n - 1) * sides + i for i in range(sides)]]
    return points, faces


def curve(points, count=60):
    """A smooth line through some points (Catmull-Rom)."""
    p = np.asarray(points, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    spans = len(p) - 3
    for x in np.linspace(0, spans, count):
        i = min(int(x), spans - 1)
        f = x - i
        a, b, c, d = p[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f**3))
    return np.array(out)


# --- materials of rocks, ice, crystal and flesh ----------------------------------------------


def fresh(name, build):
    if name not in _hulls:
        _hulls[name] = build(Tree(name))
    return _hulls[name]


def rock_material(name, base=(0.2, 0.165, 0.135), tint=(0.36, 0.26, 0.17), glow=None, growth=None, scale=1.0):
    """The rocks of obstacle.ts: two tones, dust in the hollows; `glow` puts heat into the cracks and
    `growth` a living crust with glowing pores on them. The size of a rock is in its scale."""

    def build(t):
        place = t.node("ShaderNodeTexCoord", "Object")
        seed = t.node("ShaderNodeObjectInfo", "Random")
        at = t.times(t.plus(place, t.join(seed * 37.0, seed * 61.0, seed * 83.0)), scale)
        patches = t.noise(at, 1.6, 4.0)
        grain = t.noise(at, 9.0, 9.0, 0.62)
        crags = t.node("ShaderNodeTexVoronoi", "Distance", {"Vector": t.plus(at, t.times(t.noise(at, 3.0, 4.0, out=1), 0.35)), "Scale": 5.5})
        pits = t.node("ShaderNodeTexVoronoi", "Distance", {"Vector": at, "Scale": 17.0})
        height = grain * 0.6 + crags * 0.45 + t.smooth(0.0, 0.4, pits) * 0.12 + t.noise(at, 40.0, 6.0) * 0.14
        colour = t.times(base, grain * 1.5 + 0.2)
        colour = t.mix(colour, t.times(tint, grain * 1.1 + 0.35), t.smooth(0.46, 0.66, patches) * 0.75)
        point = t.node("ShaderNodeNewGeometry", "Pointiness")
        colour = t.times(colour, t.smooth(0.42, 0.56, point) * 0.75 + 0.55)
        colour = t.times(colour, seed * 0.5 + 0.75)
        rough, light, normal = 0.92, None, t.bump(height, 0.75, 0.12)
        if glow:
            crack = (t.noise(at, 1.9, 5.0, 0.6) - 0.5).abs()
            hot = t.smooth(0.017, 0.0, crack) * t.smooth(0.47, 0.66, t.noise(at, 0.9, 2.0)) * t.smooth(0.25, 0.55, (seed * 7.3).fract())
            light = t.times(t.mix(glow, tuple(min(c * 2.2, 1.0) for c in glow), hot), hot * 3.2)
        if growth:
            skin = t.smooth(0.44, 0.60, t.noise(at, 1.9, 5.0))
            pore = t.node("ShaderNodeTexVoronoi", None, {"Vector": at, "Scale": 6.0})
            bulb = t.smooth(0.32, 0.06, V(t, pore.outputs["Distance"])) * t.smooth(0.78, 0.80, t.split(V(t, pore.outputs["Color"]))[0])
            colour = t.mix(colour, t.times(tint, t.noise(at, 14.0, 6.0) * 1.4 + 0.2), skin * 0.85)
            rough = t.lerp(0.92, 0.42, skin)
            light = t.times(growth, bulb * skin * 2.2)
        return t.surface(colour, 0.0, rough, normal, glow=light, glow_strength=1.0)

    return fresh("rock:" + name, build)


def ice_material(name="ice", base=(0.5, 0.64, 0.74), tint=(0.08, 0.26, 0.42), glow=0.0):
    def build(t):
        place = t.node("ShaderNodeTexCoord", "Object")
        seed = t.node("ShaderNodeObjectInfo", "Random")
        at = t.plus(place, t.join(seed * 37.0, seed * 61.0, seed * 83.0))
        warp = t.plus(at, t.times(t.noise(at, 2.0, 4.0, out=1), 0.30))
        cracks = t.node("ShaderNodeTexVoronoi", "Distance", {"Vector": warp, "Scale": 2.2}, feature="DISTANCE_TO_EDGE")
        small = t.node("ShaderNodeTexVoronoi", "Distance", {"Vector": warp, "Scale": 7.5}, feature="DISTANCE_TO_EDGE")
        near_big = t.smooth(0.42, 0.60, t.noise(at, 1.3, 3.0))
        sheet = (t.smooth(0.028, 0.0, cracks) * near_big).max(t.smooth(0.03, 0.0, small) * (1.0 - near_big) * 0.55)
        point = t.node("ShaderNodeNewGeometry", "Pointiness")
        snow = t.smooth(0.44, 0.62, t.noise(at, 2.6, 9.0, 0.66) + (point - 0.5) * 2.4) * (1.0 - sheet * 0.6)
        deep = t.smooth(0.60, 0.40, t.noise(at, 1.1, 6.0))
        colour = t.mix(t.mix(tuple(c * 0.55 for c in base), tuple(c * 0.8 for c in tint), deep.max(sheet * 0.9)), tuple(min(c * 1.3, 0.92) for c in base), snow)
        height = t.noise(at, 6.0, 12.0, 0.66) * 0.75 + snow * 0.22 - sheet * 0.22 + t.noise(at, 28.0, 6.0) * 0.10
        # Light that wandered through the block shows in its thin places and in the cracks.
        lit = t.times((0.22, 0.58, 1.0), (sheet * 0.5 + deep * 0.22) * glow) if glow else None
        return t.surface(colour, 0.0, t.lerp(0.24, 0.8, snow), t.bump(height, 0.8, 0.11), coat=0.25, glow=lit,
                         **{"Subsurface Weight": 0.3, "Subsurface Radius": (0.12, 0.3, 0.5), "Subsurface Scale": 0.2})  # fmt: skip

    return fresh(name, build)


def crystal_material(name="crystal", base=(0.3, 0.27, 0.52), tint=(0.82, 0.72, 1.0), glow=(0.4, 0.22, 1.0), power=1.0, rough=0.05, deep=0.5, scale=1.0):
    """Cut stone. Every facet throws back light of its own, as the glass of obstacle.ts does; the foot
    glows. `along` and `tone` are stored with the mesh. `scale` is 1 for a bundle of radius 1."""

    def build(t):
        along, tone = t.attribute("along"), t.attribute("tone")
        place = t.times(t.node("ShaderNodeTexCoord", "Object"), scale)
        seed = t.node("ShaderNodeObjectInfo", "Random")
        glass = t.node("ShaderNodeLayerWeight", "Facing", {"Blend": 0.5})
        normal = t.node("ShaderNodeNewGeometry", "True Normal")
        cut = t.node("ShaderNodeVectorMath", operation="FLOOR", inputs={0: t.times(normal, 7.0)})
        k = t.node("ShaderNodeTexWhiteNoise", 0, {0: t.plus(cut, t.join(tone * 40.0, seed * 60.0, 0.0))})
        # Streaks inside the stone run along it and shift from facet to facet.
        inside = t.noise(t.plus(t.times(place, 3.0), t.times(normal, 2.0)), 2.2, 6.0, 0.62)
        fire = k**3.0 * (t.smooth(0.38, 0.68, inside) * 0.8 + 0.2)
        core = (1.0 - along) ** 2.0 * 0.55 + t.smooth(0.56, 0.74, inside) * 0.18
        colour = t.mix(glow, tint, (k * 0.7 + along * 0.25 + glass * 0.2).clamp())
        light = t.times(colour, (core * (0.6 + 0.6 * tone) + fire * 0.75 + glass**3.0 * 0.22 + 0.035) * power)
        body = t.mix(tuple(c * 0.10 for c in base), tuple(c * c * deep for c in tint), k * 0.35 + along * 0.15)
        return t.surface(body, 0.0, t.lerp(rough, rough + 0.16, k), None, coat=1.0, glow=light,
                         **{"Transmission Weight": 0.35, "IOR": 1.55})  # fmt: skip

    return fresh(name, build)


def flesh_material(name="flesh", base=(0.10, 0.045, 0.040), tint=(0.045, 0.07, 0.03), glow=(0.22, 1.0, 0.3), power=1.0, scale=1.0, vein=0.5, wet=0.6, sss=0.25):
    """Living hide: wrinkles, veins and light organs. Object space, in metres times `scale`."""

    def build(t):
        at = t.times(t.node("ShaderNodeTexCoord", "Object"), scale)
        warp = t.plus(at, t.times(t.noise(at, 1.1, 4.0, out=1), 0.7))
        plates = t.node("ShaderNodeTexVoronoi", "Distance", {"Vector": warp, "Scale": 1.7}, feature="DISTANCE_TO_EDGE")
        folds = t.noise(warp, 2.6, 9.0, 0.6)
        ridge = (t.noise(warp, 1.3, 6.0) - 0.5).abs()
        colour = t.mix(t.times(base, folds * 1.7 + 0.15), t.times(tint, folds * 1.6 + 0.2), t.smooth(0.42, 0.62, t.noise(at, 0.55, 5.0)))
        colour = t.times(colour, t.smooth(0.0, 0.16, plates) * 0.7 + 0.3)
        height = folds * 0.7 + t.smooth(0.0, 0.25, plates) * 0.5 - t.smooth(0.05, 0.0, ridge) * 0.3 + t.noise(at, 14.0, 6.0) * 0.12
        pore = t.node("ShaderNodeTexVoronoi", None, {"Vector": warp, "Scale": 3.1})
        organ = t.smooth(0.24, 0.04, V(t, pore.outputs["Distance"])) * t.smooth(0.84, 0.86, t.split(V(t, pore.outputs["Color"]))[0])
        lines = t.smooth(0.014, 0.0, ridge) * t.smooth(0.45, 0.65, t.noise(at, 0.7, 3.0)) * vein
        light = t.times(glow, (organ * 1.6 + lines) * power)
        return t.surface(colour, 0.0, t.lerp(0.62, 0.28, folds * wet), t.bump(height, 0.85, 0.35), coat=wet * 0.6, glow=light,
                         **{"Subsurface Weight": sss, "Subsurface Radius": (1.0, 0.35, 0.2), "Subsurface Scale": 0.12})  # fmt: skip

    return fresh(name, build)


def glow_material(name, colour, power=1.0, rim=0.0, alpha=1.0):
    """Plain light. With `rim` a shell of energy: bright where it is seen edge on, clear in the middle."""

    def build(t):
        emission = t.node("ShaderNodeEmission", inputs={"Color": colour, "Strength": power})
        if rim:
            facing = t.node("ShaderNodeLayerWeight", "Facing", {"Blend": 0.5})
            share = facing**rim
            clear = t.node("ShaderNodeBsdfTransparent")
            lit = t.node("ShaderNodeEmission", inputs={"Color": colour, "Strength": share * power + 0.02 * power})
            emission = t.node("ShaderNodeAddShader", inputs={0: clear, 1: lit})
        t.put(t.output.inputs[0], emission)
        t.material.cycles.emission_sampling = "NONE"
        return t.material

    return fresh("glow:" + name, build)


def _streak_material():
    """One material for every streak and dot of light: colour in `tint`, shape in the coordinates."""

    def build(t):
        x, y, kind = [V(t, o) for o in t.node("ShaderNodeSeparateXYZ", None, {0: t.node("ShaderNodeUVMap", uv_map="uv")}).outputs]
        colour = t.attribute("tint", out="Color")
        form = t.node("ShaderNodeSeparateXYZ", None, {0: t.attribute("form", out="Vector")})
        tail, sharp, round_ = (V(t, o) for o in form.outputs)
        u = x * 2.0 - 1.0
        across = t.math("EXPONENT", u * u * sharp * -1.0) * t.smooth(1.0, 0.75, u.abs())
        along = ((1.0 - y).max(0.0) ** tail) * t.smooth(0.0, 0.03, y)
        v = y * 2.0 - 1.0
        r2 = u * u + v * v
        dot = t.math("EXPONENT", r2 * sharp * -1.0) * t.smooth(1.0, 0.0, r2.sqrt())
        level = t.lerp(across * along, dot, round_)
        lit = t.node("ShaderNodeEmission", inputs={"Color": colour, "Strength": level})
        t.put(t.output.inputs[0], t.node("ShaderNodeAddShader", inputs={0: t.node("ShaderNodeBsdfTransparent"), 1: lit}))
        t.material.cycles.emission_sampling = "NONE"
        return t.material

    return fresh("streaks", build)


class Picture:
    """See the head of this file. Nothing is rendered before `finish`."""

    def __init__(self, chapter=None, fov=38.0, size=(3200, 1800), quality="final", seed=1, alpha=False):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        for cache in (_hulls, _models):
            cache.clear()
        self.scene = bpy.context.scene
        self.chapter, self.quality, self.alpha = chapter, quality, alpha
        if quality == "draft":
            size = tuple(round(s * 1280 / size[0]) for s in size)
        self.size = size
        # Rendered larger than it is kept, so that thin lines of light stay clean. A mission needs less
        # of that: most screens make its picture smaller once more.
        self.work = tuple(int(s * (0.75 if quality == "draft" else 1.5 if alpha else 1.2)) for s in size)
        # Portraits have no fires and no clouds.
        sk.finer = 1.0 if alpha else size[1] / 720
        self.lens = sk.Lens(fov, size[0] / size[1])
        self.rng = np.random.default_rng(seed)
        self.streaks = []
        self.backdrop = None
        self.world = None
        self.clock = time.time()
        camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
        camera.data.sensor_fit = "VERTICAL"
        camera.data.angle_y = math.radians(fov)
        camera.data.clip_start, camera.data.clip_end = 0.05, 1e6
        camera.matrix_world = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        self.link(camera)
        self.scene.camera = self.camera = camera

    # -- places --

    def at(self, u, v, distance):
        """The point that shows at (u, v), that far into the picture."""
        way = self.lens.ray(u, v)
        return way * (distance / way[2])

    def shows(self, p):
        """Where a point shows in the picture."""
        x, y, z = p
        return 0.5 + x / z / (2 * self.lens.tan * self.lens.aspect), 0.5 - y / z / (2 * self.lens.tan)

    def span(self, distance):
        """Height of what the picture shows at a distance."""
        return 2 * self.lens.tan * distance

    def link(self, obj):
        self.scene.collection.objects.link(obj)
        return obj

    # -- light --

    def sun(self, way, colour=(1, 1, 1), strength=3.0, softness=0.6):
        """Light from a direction (towards the light). Strength 1 lights a white wall facing it with 1."""
        lamp = bpy.data.lights.new("sun", "SUN")
        lamp.color, lamp.energy, lamp.angle = colour, strength * math.pi, math.radians(softness)
        obj = self.link(bpy.data.objects.new("sun", lamp))
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = Vector(blender(unit(way))).to_track_quat("Z", "Y")
        return obj

    def lamp(self, place, colour=(1, 1, 1), strength=1.0, reach=10.0, radius=None):
        """Light from a point: as strong as a sun of this strength at the distance `reach`."""
        lamp = bpy.data.lights.new("lamp", "POINT")
        lamp.color, lamp.energy = colour, 4 * math.pi**2 * reach**2 * strength
        lamp.shadow_soft_size = radius if radius is not None else reach * 0.08
        obj = self.link(bpy.data.objects.new("lamp", lamp))
        obj.location = blender(place)
        return obj

    def surround(self, strength=1.0, look=(0, 0, 0), lamps=(), flat=(0, 0, 0), chapter=None, changes=None):
        """The sky of the chapter all around, for reflections and shadows that are not black."""
        chapter = chapter or self.chapter
        if chapter:
            sky = sk.surroundings(chapter, look=look, lamps=lamps, changes=changes)
        else:
            sky = np.zeros((256, 512, 4), np.float32)
        sky[..., :3] = sky[..., :3] * strength + np.array(flat, np.float32)
        if not chapter:
            u, v = np.meshgrid((np.arange(512) + 0.5) / 512, (np.arange(256) + 0.5) / 256)
            phi, theta = (0.5 - u) * 2 * np.pi, v * np.pi
            ways = np.stack([-np.cos(phi) * np.sin(theta), np.cos(theta), -np.sin(phi) * np.sin(theta)], -1)
            for way, colour, wide in lamps:
                angle = np.arccos(np.clip(ways @ unit(way), -1, 1))
                sky[..., :3] += np.exp(-((angle / math.radians(wide)) ** 2))[..., None] * np.array(colour)
        world = bpy.data.worlds.new("sky")
        self.scene.world = world
        nodes, links = world.node_tree.nodes, world.node_tree.links
        nodes.clear()
        texture = nodes.new("ShaderNodeTexEnvironment")
        texture.image = self.picture_of(sky, "surroundings")
        background = nodes.new("ShaderNodeBackground")
        output = nodes.new("ShaderNodeOutputWorld")
        links.new(texture.outputs[0], background.inputs[0])
        links.new(background.outputs[0], output.inputs[0])
        world.cycles.sampling_method = "MANUAL"
        world.cycles.sample_map_resolution = 256
        self.world = world

    def picture_of(self, array, name="painted"):
        """An array of linear light as an image that Cycles can read."""
        height, width = array.shape[:2]
        image = bpy.data.images.new(name, width, height, alpha=True, float_buffer=True)
        image.colorspace_settings.name = "Non-Color"
        image.alpha_mode = "CHANNEL_PACKED"
        image.pixels.foreach_set(np.ascontiguousarray(array[::-1], np.float32).reshape(-1))
        image.pack()
        return image

    # -- things --

    def model(self, name, place, heading=(0, 0, 0), scale=1.0, livery=None, strips=1.0, engines=1.0, damage=0.0, hide=(), turn=None,
              poses=None, only=None, embers=1.0, ghost=None, flames=None, flame_length=1.0, part_strips=None, part_damage=None, cast=True):  # fmt: skip
        """Puts a model of the game into the picture. `heading` is yaw, pitch and roll in degrees;
        `poses` maps parts to turns about their pivots (matrices, see `pose` and `about`)."""
        if name not in _models:
            _models[name] = Source(name)
        source = _models[name]
        turn = turned(*heading) if turn is None else np.asarray(turn, float)
        ship = Ship(name, place, turn, scale)
        livery = livery or model_paint(name)
        seed = float(self.rng.random())
        base = Matrix(_matrix(turn, place, scale).tolist())

        def fits(part, names):
            return any(part == n or (n.endswith("*") and part.startswith(n[:-1])) for n in names)

        for obj in source.objects:
            part = obj.name.split(".")[0]
            plain = part[:-6] if part.endswith("_glass") else part
            local = obj.matrix_basis
            if obj.type != "MESH":
                if obj.parent is not None:
                    outward = TO_BLENDER.T @ np.array((local.to_quaternion() @ Vector((0, -1, 0)))[:])
                    ship.points[part] = (TO_BLENDER.T @ np.array(local.translation[:]), outward, local.to_scale()[0])
                continue
            if fits(plain, hide) or (only and not fits(plain, only)):
                continue
            copy = obj.copy()
            copy.data = source.mesh(obj, livery)
            if ghost:
                copy.data = obj.data.copy()
                copy.data.materials.clear()
                copy.data.materials.append(ghost)
            copy.parent = None
            copy.hide_render = False
            m = base.copy()
            for names, angle in (poses or {}).items():
                if fits(plain, (names,) if isinstance(names, str) else names):
                    pivot = source.pivots.get(plain, np.zeros(3))
                    r = angle(pivot) if callable(angle) else angle
                    m = m @ Matrix(_matrix(np.eye(3), pivot).tolist()) @ Matrix(_matrix(r, (0, 0, 0)).tolist()) @ Matrix(_matrix(np.eye(3), -pivot).tolist())
            copy.matrix_world = m @ local
            level = strips
            for names, value in (part_strips or {}).items():
                if fits(plain, (names,) if isinstance(names, str) else names):
                    level = value
            hurt = damage
            for names, value in (part_damage or {}).items():
                if fits(plain, (names,) if isinstance(names, str) else names):
                    hurt = value
            copy["strips"], copy["engines"], copy["damage"], copy["seed"], copy["embers"] = float(level), float(engines), float(hurt), seed, float(embers)
            copy.visible_shadow = cast
            self.link(copy)
            ship.objects[plain] = copy
        if flames is None:
            flames = 1.0 if engines > 0 else 0.0
        if flames:
            self.flames(ship, livery, flames, flame_length)
        return ship

    def flames(self, ship, livery, power=1.0, length=1.0):
        """Exhaust: a white core in a sheath of colour, and a long, thin trail."""
        colour = np.array(paint(livery)["engine"])
        human = livery in ("player", "freighter", "freighterFrost", "lander", "small", "rescue")
        for name in ship.points:
            if not name.startswith("exhaust") and not name.startswith("nozzle"):
                continue
            place, way, radius = ship.point(name)
            hot = colour * 0.35 + 0.65
            size = radius * 1.0
            reach = size * (11 if human else 8) * length
            self.streak(place, place + way * reach, size * 1.55, colour * 6 * power, tail=2.2, sharp=3.0)
            self.streak(place, place + way * reach * 0.5, size * 0.95, hot * 16 * power, tail=2.0, sharp=3.5)
            self.streak(place, place + way * reach * 4.5, size * 0.85, colour * 0.9 * power, tail=1.6, sharp=4.0)
            self.dot(place + way * size * 0.3, size * 2.6, colour * 2.2 * power, sharp=5.0)
            self.dot(place + way * size * 0.3, size * 1.05, hot * 12 * power, sharp=4.0)

    def add(self, name, points, faces, material, place=(0, 0, 0), turn=None, scale=1.0, smooth=True, attributes=None):
        """A mesh of points in game space."""
        mesh = make_mesh(name, points, faces, material, smooth)
        for key, values in (attributes or {}).items():
            mesh.attributes.new(key, "FLOAT", "POINT").data.foreach_set("value", np.asarray(values, np.float32))
        obj = self.link(bpy.data.objects.new(name, mesh))
        obj.matrix_world = Matrix(_matrix(np.eye(3) if turn is None else turn, place, scale).tolist())
        return obj

    def kit(self, name, geo, livery, place=(0, 0, 0), turn=None, scale=1.0, strips=1.0, engines=1.0, damage=0.0, embers=1.0):
        """Geometry made with shipkit (`Geo`, `box`, `pipe`, ...), painted like a model of the game."""
        import shipkit

        record = shipkit._finish_mesh(geo, 40.0)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(record["position"].tolist(), [], record["tris"].tolist())
        mesh.normals_split_custom_set(record["blender_normals"].reshape(-1, 3).tolist())
        mesh.uv_layers.new(name="uv").data.foreach_set("uv", record["uvs"].reshape(-1).astype(np.float32))
        mesh.color_attributes.new("mask", "FLOAT_COLOR", "CORNER").data.foreach_set("color", record["colours"].reshape(-1).astype(np.float32))
        dress(mesh, livery)
        obj = self.link(bpy.data.objects.new(name, mesh))
        obj.matrix_world = Matrix(_matrix(np.eye(3) if turn is None else turn, place, scale).tolist())
        obj["strips"], obj["engines"], obj["damage"], obj["seed"], obj["embers"] = float(strips), float(engines), float(damage), float(self.rng.random()), float(embers)
        return obj

    def dome(self, place, radius, colour=(0.58, 0.36, 1.0), power=1.0, turn=None, level=4, part=None):
        """A shield: a shell that shows at its rim, with a net of six-sided cells on it."""
        ball, faces = ball_points(6)
        self.add("dome", ball, faces, glow_material("dome", colour, 0.75 * power, rim=2.6), place, turn, radius)
        points, tris = ball_points(level)
        middles = points[tris].mean(1)
        middles /= np.linalg.norm(middles, axis=1, keepdims=True)
        edges = {}
        for i, tri in enumerate(tris):
            for a, b in ((0, 1), (1, 2), (2, 0)):
                edges.setdefault(tuple(sorted((tri[a], tri[b]))), []).append(i)
        m = np.eye(3) if turn is None else turn
        for pair in edges.values():
            p, q = (np.asarray(place, float) + m @ middles[i] * radius * 1.002 for i in pair)
            n = unit((p + q) / 2 - place)
            facing = abs(n @ unit(place))
            level_ = (1 - facing) ** 1.5 * 1.1 + 0.05
            if part is None or part(n):
                self.streak(p, q, radius * 0.0075, np.asarray(colour) * 2.4 * level_ * power, tail=0, sharp=2.5)

    def rock(self, place, radius, material, seed=0, turn=None, level=6, ice=False, stretch=(1, 1, 1)):
        """One boulder. Shapes are kept, so many rocks of a few seeds cost little."""
        key = f"rock{seed}:{level}:{ice}:{material.name}"
        mesh = bpy.data.meshes.get(key)
        if mesh is None:
            points, faces = rock_shape(seed, level, ice)
            mesh = make_mesh(key, points, faces, material)
            mesh.name = key
        obj = self.link(bpy.data.objects.new("rock", mesh))
        if turn is None:
            turn = turned(*self.rng.uniform(0, 360, 3))
        m = _matrix(turn, place, radius)
        m[:3, :3] = m[:3, :3] @ np.diag([stretch[0], stretch[2], stretch[1]])
        obj.matrix_world = Matrix(m.tolist())
        return obj

    def rocks(self, count, material, place, size=(0.5, 3.0), power=3.0, shapes=6, level=4, ice=False, avoid=(), maker=None):
        """Many of them. `place(rng)` gives a point or None; `avoid` lists circles in the picture,
        (u, v, radius) with the radius as a share of the height, that small rocks keep out of."""
        done = 0
        for _ in range(count * 4):
            if done >= count:
                break
            p = place(self.rng)
            if p is None or p[2] < 1:
                continue
            u, v = self.shows(p)
            r = size[0] + (size[1] - size[0]) * self.rng.random() ** power
            reach = r / self.span(p[2])
            if any(math.hypot((u - a) * self.lens.aspect, v - b) < c + reach for a, b, c in avoid):
                continue
            if maker:
                maker(p, r)
            else:
                self.rock(p, r, material, int(self.rng.integers(shapes)), level=level, ice=ice)
            done += 1

    def box(self, u=(0, 1), v=(0, 1), z=(50, 500), power=1.0):
        """Places spread over a part of the picture and a range of distances, for `rocks`."""
        return lambda rng: self.at(rng.uniform(*u), rng.uniform(*v), z[0] + (z[1] - z[0]) * rng.random() ** power)

    def belt(self, start, end, wide=10.0, thick=4.0):
        """Places along a line between two points."""
        a, b = np.asarray(start, float), np.asarray(end, float)
        return lambda rng: a + (b - a) * rng.random() + rng.normal(size=3) * (wide, thick, wide)

    def crystal(self, place, radius, material=None, seed=0, turn=None, bundles=None, slender=1.0, root=None):
        """A bundle of six-sided crystals on all sides of a core, as crystalShapes.ts grows them."""
        material = material or crystal_material()
        key = f"crystal{seed}:{bundles}:{slender}:{material.name}"
        mesh = bpy.data.meshes.get(key)
        if mesh is None:
            rng = np.random.default_rng(seed + 900)
            points, faces, along, tones = [], [], [], []
            count = bundles or int(rng.integers(11, 17))
            for i in range(count):
                y = 1 - 2 * (i + 0.5) / count
                phi = i * 2.399963 + rng.uniform(-0.35, 0.35)
                r = math.sqrt(1 - y * y)
                out = unit(np.array([r * math.cos(phi), y, r * math.sin(phi)]) + rng.uniform(-0.2, 0.2, 3))
                main = rng.uniform(0.075, 0.15) * slender
                shoots = [(out, main, rng.uniform(0.72, 1.08))]
                for _ in range(rng.integers(3, 8)):
                    share = rng.uniform(0.25, 0.8)
                    shoots.append((unit(out + np.cross(out, rng.normal(size=3)) * rng.uniform(0.2, 0.6)), main * share, 0.42 + share * rng.uniform(0.25, 0.6)))
                for way, width, reach in shoots:
                    self._prism(points, faces, along, tones, way * 0.16, way, min(reach, 1.08) - 0.16, width, rng)
            mesh = make_mesh(key, np.array(points), faces, material, smooth=False)
            mesh.name = key
            mesh.attributes.new("along", "FLOAT", "POINT").data.foreach_set("value", np.array(along, np.float32))
            mesh.attributes.new("tone", "FLOAT", "POINT").data.foreach_set("value", np.array(tones, np.float32))
        obj = self.link(bpy.data.objects.new("crystal", mesh))
        turn = turned(*self.rng.uniform(0, 360, 3)) if turn is None else turn
        obj.matrix_world = Matrix(_matrix(turn, place, radius).tolist())
        return obj

    def shards(self, prisms, material=None, seed=0, name="shards"):
        """Single crystals: a list of (foot, direction, length, radius)."""
        rng = np.random.default_rng(seed)
        points, faces, along, tones = [], [], [], []
        for foot, way, length, radius in prisms:
            self._prism(points, faces, along, tones, np.asarray(foot, float), unit(way), length, radius, rng)
        return self.add(name, np.array(points), faces, material or crystal_material(), smooth=False, attributes={"along": along, "tone": tones})

    @staticmethod
    def _prism(points, faces, along, tones, base, axis, length, radius, rng):
        side = unit(np.cross(axis, (0, 1, 0) if abs(axis[1]) < 0.9 else (1, 0, 0)))
        up = np.cross(axis, side)
        turn, tone = rng.uniform(0, math.pi), rng.random()
        angles = np.array([turn + i * math.pi / 3 + s for i in range(6) for s in (-0.075, 0.075)])
        ring = np.cos(angles)[:, None] * side + np.sin(angles)[:, None] * up
        shoulder = max(length - radius * 1.5, length * 0.5)
        start = len(points)
        points += list(base + ring * radius * 0.78) + list(base + axis * shoulder + ring * radius)
        points.append(base + axis * length + side * rng.uniform(-0.45, 0.45) * radius + up * rng.uniform(-0.45, 0.45) * radius)
        along += [0.0] * 12 + [shoulder / length] * 12 + [1.0]
        tones += [tone] * 25
        for i in range(12):
            j = (i + 1) % 12
            faces.append([start + i, start + j, start + 12 + j, start + 12 + i])
            faces.append([start + 12 + i, start + 12 + j, start + 24])

    # -- light in the air --

    def streak(self, start, end, width, colour, tail=1.0, sharp=3.0):
        """A line of light, brightest at `start`; `tail` 0 keeps it even. Width in metres."""
        self.streaks.append((np.asarray(start, float), np.asarray(end, float), width, np.asarray(colour, float), tail, sharp, 0.0))

    def ribbon(self, line, width, colour, tail=0.0, sharp=3.0, span=(0.0, 1.0), fade=None):
        """A line of light through many points. `width` is one number or one for each point;
        `fade` gives the brightness at each point."""
        line = np.asarray(line, float)
        ahead = np.gradient(line, axis=0)
        if np.allclose(line[0], line[-1]):
            ahead[0] = ahead[-1] = line[1] - line[-2]
        side = np.cross(ahead, line)
        side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-12)
        side = side * np.broadcast_to(np.asarray(width, float), len(line))[:, None]
        colours = np.asarray(colour, float) * np.broadcast_to(np.asarray(1.0 if fade is None else fade, float), len(line))[:, None]
        at = np.linspace(*span, len(line))
        for i in range(len(line) - 1):
            corners = (line[i] - side[i], line[i] + side[i], line[i + 1] + side[i + 1], line[i + 1] - side[i + 1])
            self.streaks.append((corners, None, None, (colours[i], colours[i], colours[i + 1], colours[i + 1]), tail, sharp, 0.0, (at[i], at[i + 1])))

    def cone(self, start, end, narrow, wide, colour, tail=1.0, sharp=3.0, pieces=20):
        """A streak that opens towards its end: searchlights, wakes, the light of a sun between rocks."""
        k = np.linspace(0, 1, pieces + 1)[:, None]
        self.ribbon(np.asarray(start, float) * (1 - k) + np.asarray(end, float) * k, (narrow + (wide - narrow) * k)[:, 0], colour, tail, sharp)

    def ring(self, centre, radius, width, colour, normal=(0, 1, 0), pieces=160, sharp=3.0, arc=(0, 360)):
        """A circle of light: a pulse, a shock wave, the rim of a gate."""
        normal = unit(normal)
        side = unit(np.cross(normal, (0.2, 1, 0.1) if abs(normal[1]) < 0.9 else (1, 0, 0)))
        up = np.cross(normal, side)
        a = np.radians(np.linspace(*arc, pieces + 1))[:, None]
        self.ribbon(np.asarray(centre, float) + (side * np.cos(a) + up * np.sin(a)) * radius, width, colour, 0.0, sharp, (0.5, 0.6))

    def dot(self, place, radius, colour, sharp=4.0):
        """A round glow that faces the eye."""
        place = np.asarray(place, float)
        self.streaks.append((place, place, radius, np.asarray(colour, float), 0.0, sharp, 1.0))

    def beam(self, start, end, width, colour, power=1.0, white=True, core=0.28):
        """A beam: a hot core in a coloured glow."""
        colour = np.asarray(colour, float)
        self.streak(start, end, width * 2.6, colour * 0.55 * power, tail=0.0, sharp=5.0)
        self.streak(start, end, width, colour * 3.0 * power, tail=0.0, sharp=4.0)
        if white:
            self.streak(start, end, width * core, (colour * 0.4 + 0.6) * 14 * power, tail=0.0, sharp=2.0)

    def bolt(self, start, end, width, colour, power=1.0, seed=0, crook=0.16, branches=5, depth=7):
        """Lightning: a line that breaks and breaks again, always sideways, with branches."""
        rng = np.random.default_rng(seed)
        colour = np.asarray(colour, float)

        def crack(a, b, amount, levels):
            line = np.array([a, b], float)
            for level in range(levels):
                step = np.diff(line, axis=0)
                away = np.linalg.norm(step, axis=1, keepdims=True)
                off = rng.normal(size=step.shape)
                off -= step * np.sum(off * step, 1, keepdims=True) / np.maximum(away**2, 1e-9)
                middle = (line[1:] + line[:-1]) / 2 + off * away * amount * (0.92**level)
                out = np.empty((len(line) * 2 - 1, 3))
                out[0::2], out[1::2] = line, middle
                line = out
            return line

        def draw(line, wide, power, fade):
            k = np.linspace(1, 0.02, len(line)) ** 0.8 if fade else np.ones(len(line))
            flicker = 0.8 + 0.4 * np.interp(np.arange(len(line)), np.arange(0, len(line) + 8, 8), rng.random(len(line) // 8 + 2)[: len(np.arange(0, len(line) + 8, 8))])
            self.ribbon(line, wide * 9, colour * 0.20 * power, sharp=5.0, fade=k * flicker)
            self.ribbon(line, wide * 2.4 * (0.4 + 0.6 * k), colour * 1.6 * power, sharp=4.0, fade=k)
            self.ribbon(line, wide * (0.25 + 0.75 * k) * flicker, (colour * 0.5 + 0.5) * 14 * power, sharp=2.2, fade=0.2 + 0.8 * k)

        main = crack(start, end, crook, depth)
        draw(main, width, power, False)
        length = np.linalg.norm(np.asarray(end, float) - start)
        for _ in range(branches):
            i = int(rng.integers(len(main) // 8, len(main) - len(main) // 6))
            way = unit(unit(main[min(i + 6, len(main) - 1)] - main[i]) + rng.normal(size=3) * (0.75, 0.75, 0.3))
            draw(crack(main[i], main[i] + way * length * rng.uniform(0.1, 0.32), crook * 1.1, depth - 2), width * 0.45, power * 0.55, True)
        return main

    def sprite(self, array, place, height, spin=0.0, power=1.0, casts=False, opacity=1.0):
        """Hangs a painted picture (premultiplied) into the scene, facing the eye."""
        place = np.asarray(place, float)
        image = self.picture_of(array)
        t = Tree("sprite")
        uv = t.node("ShaderNodeUVMap", uv_map="uv")
        texture = t.image(image, uv, None, extension="CLIP", interpolation="Cubic")
        lit = t.node("ShaderNodeEmission", inputs={"Color": V(t, texture.outputs[0]), "Strength": power * opacity})
        hole = 1.0 - V(t, texture.outputs[1]) * opacity
        clear = t.node("ShaderNodeBsdfTransparent", inputs={0: t.join(hole, hole, hole)})
        t.put(t.output.inputs[0], t.node("ShaderNodeAddShader", inputs={0: lit, 1: clear}))
        t.material.cycles.emission_sampling = "NONE"
        forward = unit(place)
        right = unit(np.cross((0, 1, 0), forward))
        up = np.cross(forward, right)
        a = math.radians(spin)
        right, up = right * math.cos(a) + up * math.sin(a), up * math.cos(a) - right * math.sin(a)
        wide = height * array.shape[1] / array.shape[0]
        corners = [place + right * x * wide / 2 + up * y * height / 2 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        mesh = make_mesh("sprite", np.array(corners), [[0, 1, 2, 3]], t.material, smooth=False)
        mesh.uv_layers.new(name="uv").data.foreach_set("uv", np.array([0, 0, 1, 0, 1, 1, 0, 1], np.float32))
        obj = self.link(bpy.data.objects.new("sprite", mesh))
        obj.visible_shadow, obj.visible_diffuse = casts, False
        return obj

    def explosion(self, place, radius, seed=1, age=0.35, light=None, power=1.0, sparks=40, smoke=(0.07, 0.06, 0.055), reach=None, spark_colour=(1.0, 0.55, 0.2), detail=768, lamp=1.0, **more):
        """A blast with its light, sparks and splinters."""
        place = np.asarray(place, float)
        detail = detail if self.quality != "draft" else detail // 2
        self.sprite(sk.fireball(detail, seed, age, smoke=smoke, light=light if light is not None else (0.3, 0.6, -0.7), **more), place, radius * 3.0, spin=seed * 77.0, power=power)
        heat = max(1.0 - age, 0.05)
        self.dot(place - unit(place) * radius * 0.2, radius * 3.4, np.array((1.0, 0.42, 0.12)) * 0.35 * heat * power, sharp=4.5)
        if lamp:
            self.lamp(place - unit(place) * radius * 0.9, (1.0, 0.55, 0.24), 5.0 * heat * lamp, reach or radius * 2.2, radius * 0.5)
        self.sparks(place, radius, sparks, spark_colour, seed)

    def sparks(self, place, radius, count=40, colour=(1.0, 0.55, 0.2), seed=0, way=None, spread=1.0, power=1.0, thick=1.0):
        """Hot splinters that fly off in all directions, or mostly along `way`."""
        rng = np.random.default_rng(seed + 77)
        colour = np.asarray(colour, float)
        for _ in range(int(count * 2.5)):
            d = unit(rng.normal(size=3) * spread + (np.zeros(3) if way is None else np.asarray(way, float)))
            a, b = radius * (0.55 + 2.3 * rng.random() ** 1.6), radius * 0.5 * rng.random() ** 2 + radius * 0.03
            p = np.asarray(place, float) + d * a
            wide = radius * (0.006 + 0.022 * rng.random() ** 3) * thick
            heat = rng.random()
            self.streak(p + d * b, p, wide, (colour * (1.1 - 0.5 * heat) + 0.35 * heat) * (2 + 14 * heat**2) * power, tail=1.4, sharp=2.5)

    def shot(self, place, way, length, width, colour, power=1.0):
        """A tracer that flies along `way`."""
        place, way = np.asarray(place, float), unit(way)
        colour = np.asarray(colour, float)
        self.streak(place, place - way * length, width * 3.2, colour * 1.2 * power, tail=0.7, sharp=4.0)
        self.streak(place, place - way * length * 0.8, width, (colour * 0.35 + 0.65) * 14 * power, tail=0.5, sharp=2.2)
        self.dot(place, width * 3.5, colour * 1.6 * power, sharp=5)

    def volley(self, start, target, count, colour, length, width, share=(0.1, 0.95), spread=0.0, power=1.0):
        start, target = np.asarray(start, float), np.asarray(target, float)
        way = target - start
        for s in np.linspace(*share, count):
            aim = target + self.rng.normal(size=3) * spread
            self.shot(start + (aim - start) * (s + self.rng.uniform(-0.02, 0.02)), way, length, width, colour, power)

    def dust(self, count=300, z=(3, 60), size=(0.004, 0.02), colour=(0.8, 0.85, 1.0), power=0.7, way=None, length=0.0):
        """Motes in front of everything; with `way` they are drawn out by the speed."""
        for _ in range(count):
            p = self.at(self.rng.random() * 1.1 - 0.05, self.rng.random() * 1.1 - 0.05, self.rng.uniform(*z))
            r = self.rng.uniform(*size) * p[2] ** 0.35
            c = np.asarray(colour, float) * self.rng.uniform(0.15, 1.0) * power
            if way is None:
                self.dot(p, r * 2.2, c, sharp=4)
            else:
                self.streak(p, p + np.asarray(way, float) * length * self.rng.uniform(0.4, 1.2), r, c, tail=0.8, sharp=3)

    def splinters(self, place, spread, count, size, livery="scrap", seed=0, stretch=(1, 1, 1)):
        """Torn plates that fly apart."""
        rng = np.random.default_rng(seed + 31)
        for _ in range(count):
            p = np.asarray(place, float) + rng.normal(size=3) * spread * stretch
            which = ("scrap_a", "scrap_b", "scrap_c")[rng.integers(3)]
            self.model("pickup_scrap", p, tuple(rng.uniform(0, 360, 3)), rng.uniform(*size), livery, only=(which,), damage=rng.uniform(0.2, 0.7), flames=0, strips=0)

    def fit(self, margin=0.035, middle=(0.5, 0.5)):
        """Moves everything in the scene so that it fills the picture: for portraits."""
        bpy.context.view_layer.update()
        things = [o for o in self.scene.objects if o.type == "MESH"]
        clouds = []
        for obj in things:
            count = len(obj.data.vertices)
            data = np.empty(count * 3, np.float32)
            obj.data.vertices.foreach_get("co", data)
            m = np.array(obj.matrix_world)
            clouds.append((data.reshape(-1, 3)[:: max(1, count // 4000)] @ m[:3, :3].T + m[:3, 3]) @ TO_BLENDER)
        points = np.concatenate(clouds)
        shift = np.zeros(3)
        for _ in range(60):
            p = points + shift
            u = 0.5 + p[:, 0] / p[:, 2] / (2 * self.lens.tan * self.lens.aspect)
            v = 0.5 - p[:, 1] / p[:, 2] / (2 * self.lens.tan)
            near = np.percentile(p[:, 2], 10)
            fill = max((u.max() - u.min()), (v.max() - v.min())) / (1 - 2 * margin)
            shift += (0, 0, near * np.clip(fill - 1, -0.3, 0.6) * 0.45)
            shift += np.array(((middle[0] - (u.max() + u.min()) / 2) * self.span(near) * self.lens.aspect, ((v.max() + v.min()) / 2 - middle[1]) * self.span(near), 0)) * 0.6
        for obj in self.scene.objects:
            if obj.type in ("MESH", "LIGHT") and not (obj.type == "LIGHT" and obj.data.type == "SUN"):
                obj.matrix_world = Matrix.Translation(blender(shift)) @ obj.matrix_world
        return shift

    def _flush_streaks(self):
        if not self.streaks:
            return
        count = len(self.streaks)
        points, uv = np.empty((count, 4, 3)), np.empty((count, 4, 2))
        tint, form = np.empty((count, 4, 3)), np.empty((count, 4, 3))
        for i, (a, b, width, colour, tail, sharp, is_dot, *span) in enumerate(self.streaks):
            low, high = span[0] if span else (0, 1)
            if b is None:
                points[i] = a
            elif is_dot:
                forward = unit(a)
                right = unit(np.cross((0, 1, 0), forward))
                up = np.cross(forward, right)
                points[i] = [a - right * width - up * width, a + right * width - up * width, a + right * width + up * width, a - right * width + up * width]
            else:
                side = np.cross(b - a, (a + b) / 2)
                if np.linalg.norm(side) < 1e-9:
                    side = np.array([1.0, 0, 0])
                side = unit(side)
                points[i] = [a - side * width, a + side * width, b + side * width, b - side * width]
            # No two of them at the same depth: Cycles drops one of two surfaces that coincide.
            points[i] *= 1 - 1.5e-5 * (i % 331)
            uv[i] = [(0, low), (1, low), (1, high), (0, high)]
            tint[i], form[i] = colour, (tail, sharp, is_dot)
        faces = np.arange(count * 4).reshape(-1, 4)
        mesh = make_mesh("streaks", points.reshape(-1, 3), faces, _streak_material(), smooth=False)
        mesh.uv_layers.new(name="uv").data.foreach_set("uv", uv.astype(np.float32).reshape(-1))
        mesh.attributes.new("tint", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", tint.astype(np.float32).reshape(-1))
        mesh.attributes.new("form", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", form.astype(np.float32).reshape(-1))
        obj = self.link(bpy.data.objects.new("streaks", mesh))
        obj.visible_shadow, obj.visible_diffuse = False, False

    # -- the sky --

    def sky(self, look=(0, 0, 0), brightness=1.0, stars=1.0, layers=(), offset=(7.0, -13.0, 21.0), hole="", chapter=None, changes=None):
        """Paints what is far away: the nebula and `layers` in front of it, the farthest first."""
        picture = sk.sky(chapter or self.chapter, self.lens, self.work, look, offset, stars, hole, samples=3 if self.quality == "draft" else 8, changes=changes)
        picture[..., :3] *= brightness
        picture[..., 3] = 0
        for layer in layers:
            picture = sk.over(layer, picture)
        self.backdrop = picture
        return picture

    def star(self, kind, u, v, radius, colour, **more):
        return sk.star(kind, self.lens, self.work, (u, v), radius, colour, **more)

    def planet(self, kind, u, v, radius, sun, colour, **more):
        return sk.planet(kind, self.lens, self.work, (u, v), radius, sun, colour, samples=1 if self.quality == "draft" else 4, **more)

    # -- the render --

    def render(self, samples=160, bounces=6, haze_reach=None):
        """Cycles on the GPU. Returns light, coverage and mist as arrays."""
        self._flush_streaks()
        scene = self.scene
        settings = bpy.context.preferences.addons["cycles"].preferences
        settings.compute_device_type = "METAL"
        settings.get_devices()
        for device in settings.devices:
            device.use = device.type == "METAL"
        scene.render.engine = "CYCLES"
        cycles = scene.cycles
        cycles.device = "GPU" if any(d.type == "METAL" for d in settings.devices) else "CPU"
        cycles.samples = max(16, int(samples * (0.25 if self.quality == "draft" else 1)))
        cycles.use_adaptive_sampling, cycles.adaptive_threshold = True, 0.02 if self.quality != "draft" else 0.06
        cycles.use_denoising, cycles.denoiser = True, "OPENIMAGEDENOISE"
        cycles.denoising_use_gpu = True
        cycles.max_bounces, cycles.diffuse_bounces, cycles.glossy_bounces = bounces, 3, 3
        cycles.transmission_bounces, cycles.transparent_max_bounces, cycles.volume_bounces = 5, 48, 0
        cycles.sample_clamp_indirect, cycles.sample_clamp_direct = 6.0, 0.0
        cycles.caustics_reflective = cycles.caustics_refractive = False
        cycles.blur_glossy = 0.4
        cycles.use_light_tree = True
        scene.render.film_transparent = True
        scene.render.resolution_x, scene.render.resolution_y = self.work
        scene.render.resolution_percentage = 100
        scene.render.use_persistent_data = False
        scene.view_settings.view_transform = "Raw"
        # Everything is in focus, as in the game: beside the sharp text of a screen, a soft background
        # looks like a picture that is too small.
        self.camera.data.dof.use_dof = False
        path = os.path.join(bpy.app.tempdir, "render.exr")
        scene.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
        scene.render.image_settings.color_depth = "32"
        scene.render.image_settings.exr_codec = "NONE"
        layer = scene.view_layers[0]
        layer.use_pass_mist = True
        if scene.world is None:
            scene.world = bpy.data.worlds.new("void")
        scene.world.mist_settings.start, scene.world.mist_settings.falloff = 0.0, "LINEAR"
        scene.world.mist_settings.depth = self.far = haze_reach or 1000.0
        scene.render.filepath = path
        before = time.time()
        bpy.ops.render.render(write_still=True)
        self.render_seconds = time.time() - before
        passes = read_exr(path)
        name = layer.name
        near = np.stack([passes[f"{name}.Combined.{c}"] for c in "RGBA"], -1)
        return near, passes[next(k for k in passes if "Mist" in k)]

    def finish(self, path, samples=160, exposure=1.0, bloom=0.35, streak=0.0, vignette=0.35, grade=None, limit=400_000,
               saturation=1.05, contrast=1.06, overlay=None, shade_left=0.0, lift=0.0, grain=0.008, bounces=6, haze=None, haze_colour=None, haze_share=0.95, haze_gain=1.0):  # fmt: skip
        """Renders, lays the picture over the sky, and writes it, at most `limit` bytes large.
        `haze` is the distance at which two thirds of the light are lost in it."""
        near, mist = self.render(samples, bounces, haze * 8 if haze else None)
        coverage = np.clip(near[..., 3:4], 0, 1)
        light = near[..., :3]
        if haze:
            # Far things sink into the colour of the sky around them.
            veil = (1 - np.exp(-np.clip(mist, 0, 1) * 8))[..., None] * coverage * haze_share
            behind = np.array(haze_colour if haze_colour is not None else (0, 0, 0), np.float32)
            if self.backdrop is not None and haze_colour is None:
                small = self.backdrop[..., :3]
                small = np.minimum(small, 1.2)
                for _ in range(5 + _extra_halvings(small)):
                    small = _halve(small)
                behind = _grow(_blur(_blur(small)), light.shape[:2])
            light = light * (1 - veil) + behind * haze_gain * veil
        if self.backdrop is not None:
            light = light + self.backdrop[..., :3] * (1 - coverage)
        if overlay is not None:
            light = overlay(light, coverage)
        light = np.maximum(np.nan_to_num(light), 0)
        if not self.alpha:
            light = light + _bloom(light * exposure, bloom, streak) / max(exposure, 1e-6)
        light = _shrink(light, self.size) * exposure
        height, width = light.shape[:2]
        u, v = np.meshgrid((np.arange(width) + 0.5) / width, (np.arange(height) + 0.5) / height)
        if vignette and not self.alpha:
            r2 = ((u - 0.55) / 0.72) ** 2 + ((v - 0.5) / 0.72) ** 2
            light *= (1 - vignette * np.clip(r2, 0, 1.6) ** 1.3 * 0.62)[..., None]
        if shade_left:
            # The briefing stands on this side.
            light *= (1 - shade_left * np.clip((0.42 - u) / 0.42, 0, 1) ** 0.8)[..., None]
        if self.alpha:
            # Straight alpha: the colour goes on under the soft edge, so that no dark line shows.
            cover = _shrink(coverage, self.size)
            light = light / np.maximum(cover, 1e-3)
        colour = _tone(light, saturation, contrast, lift, grade)
        if grain and not self.alpha:
            colour += np.random.default_rng(5).normal(size=(height, width, 1)) * grain * (0.35 + 0.65 * (1 - colour.mean(-1, keepdims=True)))
        colour = np.clip(colour, 0, 1)
        if self.alpha:
            colour = np.where(cover > 1e-3, colour, 0)
        else:
            cover = np.ones((height, width, 1), np.float32)
        size, quality = write_picture(np.concatenate([colour, cover], -1), path, limit, self.alpha)
        if self.quality != "draft" and not self.alpha:
            # The star map lists five missions at once: too much work for the large files.
            small = _shrink(np.concatenate([colour, cover], -1), THUMB)
            write_picture(small, os.path.join(os.path.dirname(path), "thumbs", os.path.basename(path)), 12_000, False)
        print(f"PICTURE {os.path.basename(path)} {size / 1000:.0f} KB q{quality} render {self.render_seconds:.1f} s, all {time.time() - self.clock:.1f} s", flush=True)
        return size


# --- finish ---------------------------------------------------------------------------------


def read_exr(path):
    """All channels of an uncompressed EXR file of 32-bit floats, in one part or in several."""
    with open(path, "rb") as f:
        data = f.read()
    is_many = struct.unpack_from("<I", data, 4)[0] & 0x1000
    at, heads = 8, []
    while data[at]:
        head = {}
        while data[at]:
            end = data.index(0, at)
            name = data[at:end].decode()
            at = data.index(0, end + 1) + 1
            size = struct.unpack_from("<i", data, at)[0]
            head[name] = data[at + 4 : at + 4 + size]
            at += 4 + size
        at += 1
        heads.append(head)
        if not is_many:
            break
    at += 1 if is_many else 0
    out = {}
    for head in heads:
        x0, y0, x1, y1 = struct.unpack("<4i", head["dataWindow"])
        width, height = x1 - x0 + 1, y1 - y0 + 1
        names, spot, channels = [], 0, head["channels"]
        while channels[spot]:
            end = channels.index(0, spot)
            if struct.unpack_from("<i", channels, end + 1)[0] != 2:
                raise ValueError("Only 32-bit floats are read")
            names.append(channels[spot:end].decode())
            spot = end + 17
        first = struct.unpack_from("<Q", data, at)[0]
        at += 8 * height
        lead = 12 if is_many else 8
        rows = np.frombuffer(data, np.uint8, height * (lead + 4 * width * len(names)), first).reshape(height, -1)[:, lead:]
        lines = np.ascontiguousarray(rows).view("<f4").reshape(height, len(names), width)
        part = head["name"][:].decode() + "." if "name" in head and "." not in names[0] else ""
        out.update({part + name: lines[:, i] for i, name in enumerate(names)})
    return out


def _shrink(picture, size):
    """To the final size: an area filter, which keeps thin lines smooth."""
    height, width = picture.shape[:2]
    if (width, height) == tuple(size):
        return picture

    def axis(data, there, dim):
        here = data.shape[dim]
        edges = np.linspace(0, here, there + 1)
        total = np.concatenate([np.zeros_like(np.take(data, [0], dim)), np.cumsum(data, dim, dtype=np.float64)], dim)
        low = np.floor(edges).astype(int).clip(0, here - 1)
        part = edges - low
        shape = [1] * data.ndim
        shape[dim] = -1
        at = np.take(total, low, dim) + np.take(data, low, dim) * part.reshape(shape)
        return np.diff(at, axis=dim) * there / here

    return axis(axis(picture, size[1], 0), size[0], 1).astype(np.float32)


def _halve(p):
    h, w = p.shape[0] // 2 * 2, p.shape[1] // 2 * 2
    p = p[:h, :w]
    return (p[0::2, 0::2] + p[1::2, 0::2] + p[0::2, 1::2] + p[1::2, 1::2]) * 0.25


def _extra_halvings(p):
    """Glow and haze are tuned at 1080 lines. Halving finer pictures this often more keeps their reach."""
    return max(0, round(math.log2(p.shape[0] / 1080)))


def _blur(p):
    for axis in (0, 1):
        q = np.pad(p, [(2, 2) if a == axis else (0, 0) for a in range(3)], mode="edge")
        cut = [slice(None)] * 3

        def part(i, q=q, cut=cut, axis=axis):
            c = list(cut)
            c[axis] = slice(i, i + p.shape[axis])
            return q[tuple(c)]

        p = part(0) * 0.0625 + part(1) * 0.25 + part(2) * 0.375 + part(3) * 0.25 + part(4) * 0.0625
    return p


def _grow(p, size):
    height, width = size
    y, x = np.linspace(-0.5 + 0.5 * p.shape[0] / height, p.shape[0] - 0.5 - 0.5 * p.shape[0] / height, height), np.linspace(-0.5 + 0.5 * p.shape[1] / width, p.shape[1] - 0.5 - 0.5 * p.shape[1] / width, width)
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = (y - y0)[:, None, None], (x - x0)[None, :, None]
    ya, yb, xa, xb = (np.clip(i, 0, n - 1) for i, n in ((y0, p.shape[0]), (y0 + 1, p.shape[0]), (x0, p.shape[1]), (x0 + 1, p.shape[1])))
    top = p[ya][:, xa] * (1 - fx) + p[ya][:, xb] * fx
    low = p[yb][:, xa] * (1 - fx) + p[yb][:, xb] * fx
    return (top * (1 - fy) + low * fy).astype(np.float32)


def _bloom(light, amount, streak):
    """Glare of everything brighter than white, over seven sizes, and a line across the brightest."""
    if not amount and not streak:
        return 0.0
    bright = np.maximum(light - 0.85, 0)
    bright = bright / (1 + bright.max(-1, keepdims=True) * 0.04)
    base = bright
    for _ in range(1 + _extra_halvings(bright)):
        base = _halve(base)
    level, total = base, 0
    weights = (0.9, 0.85, 0.8, 0.75, 0.7, 0.6)
    for w in weights:
        level = _blur(_blur(level))
        total = total + _grow(level, light.shape[:2]) * w
        if min(level.shape[:2]) < 16:
            break
        level = _halve(level)
    out = total * amount * 0.28
    if streak:
        line = np.maximum(base - 4.0, 0)
        for reach in (6, 18, 54):
            kernel = np.exp(-np.abs(np.arange(-3 * reach, 3 * reach + 1)) / reach)
            kernel /= kernel.sum()
            n = line.shape[1] + len(kernel)
            f = np.fft.rfft(line, n, axis=1) * np.fft.rfft(kernel, n)[None, :, None]
            line = np.maximum(np.fft.irfft(f, n, axis=1)[:, 3 * reach : 3 * reach + line.shape[1]], 0)
        out = out + _grow(_blur(line).astype(np.float32), light.shape[:2]) * np.array((0.55, 0.8, 1.25)) * streak
    return out


def _film(c):
    return (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081)


def _tone(light, saturation, contrast, lift, grade):
    """The film of the game: ACES (as Babylon.js fits it) with a little contrast."""
    into = np.array([[0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777]])
    back = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]])
    # Strong light keeps some of its hue: orange paint in the sun shall not turn yellow.
    c = _film(light @ into.T)
    c = np.clip(c @ back.T, 0, 1)
    peak = np.maximum(light.max(-1, keepdims=True), 1e-6)
    held = light / peak * np.clip(_film(peak) * 1.02, 0, 1)
    c = c * 0.62 + held * 0.38
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)
    grey = (c @ np.array((0.2126, 0.7152, 0.0722)))[..., None]
    c = grey + (c - grey) * saturation
    c = (c - 0.42) * contrast + 0.42
    if lift:
        c = c + lift * (1 - c) ** 3
    if grade is not None:
        shadows, highlights = grade
        grey = np.clip(grey, 0, 1)
        c = c * (1 + (np.array(shadows) - 1) * (1 - grey) + (np.array(highlights) - 1) * grey)
    return c.astype(np.float32)


def write_picture(pixels, path, limit, alpha):
    """Writes the best quality that fits the limit, as AVIF or WebP by the name of the file."""
    height, width = pixels.shape[:2]
    image = bpy.data.images.new("final", width, height, alpha=alpha, float_buffer=False)
    image.colorspace_settings.name = "sRGB"
    image.alpha_mode = "STRAIGHT" if alpha else "NONE"
    image.pixels.foreach_set(np.ascontiguousarray(pixels[::-1], np.float32).reshape(-1))
    image.file_format = "AVIF" if path.endswith(".avif") else "WEBP"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    # The scales differ: AVIF at 66 looks like WebP at 88, and nobody sees what more would add.
    low, high, best = 30, 66 if path.endswith(".avif") else 92, None
    while low <= high:
        middle = (low + high + 1) // 2
        image.save(filepath=path, quality=middle)
        if os.path.getsize(path) <= limit:
            best, low = middle, middle + 1
        else:
            high = middle - 1
    image.save(filepath=path, quality=best or 30)
    bpy.data.images.remove(image)
    return os.path.getsize(path), best or 30


# --- what the scenes share -------------------------------------------------------------------

# All pictures by name; `picture` puts them here.
PICTURES = {}
# Colours of shots and lights, those of the game.
PLASMA = (0.86, 0.1, 1.0)
PULSE = (0.25, 0.62, 1.0)
DANGER = (1.0, 0.03, 0.02)


def picture(name, **camera):
    """Registers a scene. It gets a `Picture` and returns what `Picture.finish` shall do."""

    def register(scene):
        def paint(quality, path):
            pic = Picture(int(name.split("-")[0]) if name[0].isdigit() else None, quality=quality, **camera)
            pic.finish(path, **(scene(pic) or {}))

        PICTURES[name] = paint
        return scene

    return register


def fog(pic, u, v, z, height, seed, opacity=0.6, wide=1.8, light=(0.4, 0.7, 0.2), look=None, **more):
    """A bank of gas that hangs between near and far things."""
    size = (int(640 * wide), 640)
    pic.sprite(sk.cloud(size, seed, light, **{**(look or {}), **more}), pic.at(u, v, z), height, opacity=opacity)


def serpent(path, count=14, first=28.0, pitch=40.0):
    """Places and turns of the links of the Leviathan along a line that starts at its head."""
    line = curve(path, 1200)
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    spot = lambda s: np.array([np.interp(s, length, line[:, i]) for i in range(3)])  # noqa: E731
    out = [(spot(0), aim(spot(24), spot(0)))]
    for i in range(count):
        at = first + i * pitch
        out.append((spot(at), aim(spot(at + pitch - 6), spot(at))))
    return out


def surface_spots(pic, u0, u1, v0, v1, count):
    """Points of the models that the camera sees, with their normals."""
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    out, tries = [], 0
    while len(out) < count and tries < 4000:
        tries += 1
        way = pic.lens.ray(pic.rng.uniform(u0, u1), pic.rng.uniform(v0, v1))
        hit, p, n, *_ = pic.scene.ray_cast(graph, (0, 0, 0), blender(way))
        if not hit:
            continue
        p, n = TO_BLENDER.T @ np.array(p[:]), TO_BLENDER.T @ np.array(n[:])
        if n @ way > 0:
            n = -n
        if any(np.linalg.norm(p - q) < 13 for q, _ in out):
            continue
        out.append((p, n))
    return out
