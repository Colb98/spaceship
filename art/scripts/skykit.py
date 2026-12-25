"""Skies of the game, painted by its own shaders inside Blender.

The nebula, the stars, the planets and the black hole of the pictures come from the GLSL in
`src/world/render/glsl` and the colours in `src/world/gen/systems.ts`, read at run time, so a
picture always shows the place that the player flies through. `gpu` runs them without a window.

    glsl(name)      a shader string of the game
    run(...)        runs a fragment program over a picture and returns it as an array
    spec(chapter)   the star system of a chapter, as written in systems.ts

Everything here works in the space of the picture: x right, y up, z into the picture. Arrays are
linear light, float32, first row at the top.
"""

import math
import os
import re

import gpu
import numpy as np
from gpu_extras.batch import batch_for_shader

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
GLSL_DIR = os.path.join(ROOT, "src", "world", "render", "glsl")

_sources = {}


def _templates(file):
    """All `const NAME = \\`...\\`` strings of a TypeScript file."""
    if file not in _sources:
        with open(os.path.join(GLSL_DIR, file + ".ts"), encoding="utf-8") as f:
            text = f.read()
        _sources[file] = text
    return _sources[file]


def glsl(file, name):
    found = re.search(r"const " + name + r"\b[^=]*= (?:/\* glsl \*/ )?`(.*?)`;", _templates(file), re.S)
    if not found:
        raise KeyError(f"{name} is not in {file}.ts")
    return re.sub(r"\$\{String\((\w+)\)\}", lambda m: _constant(file, m[1]), found[1])


def _constant(file, name):
    return re.search(r"const " + name + r" = ([\d.]+)", _templates(file))[1]


def branch(file, table, kind):
    """One entry of a table such as HEIGHT_BODY, which holds a piece of shader per planet type."""
    body = _templates(file).split("const " + table, 1)[1]
    found = re.search(r"\n  " + kind + r": `(.*?)`,", body, re.S)
    return found[1] if found else ""


# --- running programs -----------------------------------------------------------------------

# Words that GLSL allows as names and Metal does not.
_RESERVED = ("thread", "half", "fragment", "vertex", "kernel", "device", "constant", "near", "far")


def number(v):
    return repr(float(v))


def vec(v):
    return f"vec{len(v)}({', '.join(number(x) for x in v)})"


def constants(**values):
    """GLSL constants. Lists of tuples become functions, called with round brackets."""
    out = []
    for name, v in values.items():
        if isinstance(v, bool):
            out.append(f"#define {name} {str(v).lower()}")
        elif isinstance(v, int):
            out.append(f"const int {name} = {v};")
        elif isinstance(v, float):
            out.append(f"const float {name} = {number(v)};")
        elif len(v) and isinstance(v[0], (tuple, list, np.ndarray)):
            kind = f"vec{len(v[0])}"
            cases = " ".join(f"if (i == {i}) return {vec(x)};" for i, x in enumerate(v))
            out.append(f"{kind} {name}(int i) {{ {cases} return {kind}(0.0); }}")
        else:
            out.append(f"const vec{len(v)} {name} = {vec(v)};")
    return "\n".join(out) + "\n"


def clean(source):
    """Turns a WebGL shader into one that Blender compiles for Metal."""
    source = re.sub(r"precision highp \w+;", "", source)
    source = re.sub(r"ivec3\((\w+\.\w\w \* [\d.]+), (\w+)\)", r"ivec3(vec3(\1, float(\2)))", source)
    for word in _RESERVED:
        source = re.sub(rf"\b{word}\b", word + "_", source)
    return source


# How many times 720 lines the picture has that is being painted; `Picture` sets it. The sizes of fires
# and clouds below, and the bands of `run`, are those that suit 720 lines.
finer = 1.0


def run(source, size, maps=(), tiles=1):
    """Runs `vec4 paint(vec2 at)` for every pixel; `at` runs from (0, 0) at the top left to (1, 1)."""
    width, height = size
    tiles = math.ceil(tiles * finer**2)
    info = gpu.types.GPUShaderCreateInfo()
    face = gpu.types.GPUStageInterfaceInfo("picture_face")
    face.smooth("VEC2", "spot")
    info.vertex_in(0, "VEC2", "pos")
    info.vertex_out(face)
    info.fragment_out(0, "VEC4", "painted")
    info.push_constant("VEC4", "window")
    textures = []
    for slot, (name, texture) in enumerate(maps):
        info.sampler(slot, "FLOAT_2D", name)
        textures.append((name, texture))
    info.vertex_source("void main() { spot = pos * 0.5 + 0.5; gl_Position = vec4(pos, 0.0, 1.0); }")
    info.fragment_source(clean(source) + """
void main() {
  vec2 at = window.xy + vec2(spot.x, 1.0 - spot.y) * window.zw;
  painted = paint(at);
}""")
    shader = gpu.shader.create_from_info(info)
    batch = batch_for_shader(shader, "TRI_STRIP", {"pos": [(-1, -1), (1, -1), (-1, 1), (1, 1)]})
    out = np.empty((height, width, 4), np.float32)
    # Bands keep each draw short, so that the system never takes the GPU away.
    edges = [round(height * i / tiles) for i in range(tiles + 1)]
    for top, bottom in zip(edges, edges[1:]):
        rows = bottom - top
        canvas = gpu.types.GPUOffScreen(width, rows, format="RGBA32F")
        with canvas.bind():
            gpu.state.blend_set("NONE")
            shader.bind()
            for name, texture in textures:
                shader.uniform_sampler(name, texture)
            shader.uniform_float("window", (0.0, top / height, 1.0, rows / height))
            batch.draw(shader)
            pixels = gpu.state.active_framebuffer_get().read_color(0, 0, width, rows, 4, 0, "FLOAT")
        pixels.dimensions = width * rows * 4
        out[top:bottom] = np.array(pixels, np.float32).reshape(rows, width, 4)[::-1]
        canvas.free()
    return out


def run_finer(source, size, tiles):
    """`run` for what hangs in the scene as a picture: as fine as the picture it is in."""
    return run(source, tuple(round(side * finer) for side in size), tiles=tiles)


def texture_of(array):
    """A picture as a texture for `run`; v runs downwards, like the rows."""
    height, width = array.shape[:2]
    data = np.ascontiguousarray(array, np.float32)
    if data.shape[2] == 3:
        data = np.concatenate([data, np.ones((height, width, 1), np.float32)], 2)
    return gpu.types.GPUTexture((width, height), format="RGBA32F",
                                data=gpu.types.Buffer("FLOAT", width * height * 4, data.reshape(-1)))  # fmt: skip


def noise():
    return glsl("noise", "NOISE_GLSL")


# --- the star systems -----------------------------------------------------------------------

_tables = {}


def _literal(text):
    """An object literal of TypeScript as Python data."""
    text = re.sub(r"//[^\n]*", "", text)
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"(?<=[{,\s])(\w+):", r"'\1':", text)
    text = text.replace("null", "None").replace("true", "True").replace("false", "False").replace("BLACK", "[0, 0, 0]")
    return eval(text, {"__builtins__": {}})


def spec(chapter):
    """The star system of a chapter, 1 to 10, as `systems.ts` writes it."""
    if "systems" not in _tables:
        with open(os.path.join(ROOT, "src", "world", "gen", "systems.ts"), encoding="utf-8") as f:
            text = f.read()
        start = text.index("= [", text.index("SYSTEM_SPECS")) + 2
        _tables["systems"] = _literal(text[start : text.index("\n];", start) + 2])
    return _tables["systems"][chapter - 1]


def planet_defaults(kind):
    if "planets" not in _tables:
        with open(os.path.join(ROOT, "src", "world", "gen", "planetKinds.ts"), encoding="utf-8") as f:
            text = f.read()
        start = text.index("= {", text.index("PLANET_DEFAULTS")) + 2
        _tables["planets"] = _literal(text[start : text.index("\n};", start) + 2])
    return _tables["planets"][kind]


# --- directions -----------------------------------------------------------------------------


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


def bearing(yaw, pitch):
    """Direction from two angles in degrees: yaw to the right, pitch up."""
    y, p = math.radians(yaw), math.radians(pitch)
    return np.array([math.sin(y) * math.cos(p), math.sin(p), math.cos(y) * math.cos(p)])


def turned(yaw=0.0, pitch=0.0, roll=0.0):
    """Rotation matrix; its columns are the right, up and forward of something that looks there."""
    forward = bearing(yaw, pitch)
    right = unit(np.cross((0, 1, 0), forward))
    up = np.cross(forward, right)
    r = math.radians(roll)
    return np.stack([right * math.cos(r) + up * math.sin(r), up * math.cos(r) - right * math.sin(r), forward], 1)


class Lens:
    """Field of view of a picture: from a place in it to a direction and back."""

    def __init__(self, fov=40.0, aspect=16 / 9):
        self.fov, self.aspect = fov, aspect
        self.tan = math.tan(math.radians(fov) / 2)

    def ray(self, u, v):
        """Direction of a place in the picture; u runs right and v down, both from 0 to 1."""
        return unit(((u * 2 - 1) * self.tan * self.aspect, (1 - v * 2) * self.tan, 1.0))

    def glsl(self):
        return constants(TAN=(self.tan * self.aspect, self.tan)) + """
vec3 rayAt(vec2 at) { return normalize(vec3((at.x * 2.0 - 1.0) * TAN.x, (1.0 - at.y * 2.0) * TAN.y, 1.0)); }
"""


# The world of Blender is seen in these directions: its Z is up here, its -Y goes into the picture.
_ROUND = """
vec3 rayAt(vec2 at) {
  float phi = (0.5 - at.x) * 6.2831853, theta = at.y * 3.14159265;
  vec3 b = vec3(cos(phi) * sin(theta), sin(phi) * sin(theta), cos(theta));
  return vec3(-b.x, b.z, -b.y);
}
"""


# --- the nebula and the stars ---------------------------------------------------------------


def _nebula_program(chapter, offset, changes):
    system = spec(chapter)
    gas = {**system["nebula"], **changes}
    lobes = [(*bearing(l["yaw"], l["pitch"]), l["size"]) for l in gas["lobes"]]
    strengths = [(l["strength"], 0.0) for l in gas["lobes"]]
    lights = [(*bearing(l["yaw"], l["pitch"]), l["depth"]) for l in gas["lights"]]
    colors = [tuple(c * l["intensity"] for c in l["color"]) for l in gas["lights"]]
    while len(lobes) < 4:
        lobes.append((0.0, 0.0, 1.0, 0.01))
        strengths.append((0.0, 0.0))
    while len(lights) < 4:
        lights.append((0.0, 0.0, 1.0, 0.5))
        colors.append((0.0, 0.0, 0.0))
    band = gas["band"]
    head = constants(
        deep=gas["deep"], thin=gas["thin"], dense=gas["dense"], accent=gas["accent"], offset=offset,
        shape=(gas["brightness"], gas["coverage"], gas["scale"], gas["turbulence"]),
        shape2=(gas["filaments"], gas["dust"], band["strength"], band["width"]),
        bandNormal=tuple(bearing(band["yaw"], band["pitch"])), contrast=float(gas["contrast"]),
        lobes=lobes, lobeStrength=strengths, lights=lights, lightColors=colors,
    )  # fmt: skip
    rift = gas.get("rift")
    if rift:
        way = turned(rift["yaw"], rift["pitch"])
        roll = math.radians(rift["roll"])
        head += "#define RIFT\n" + constants(
            riftAt=(*bearing(rift["yaw"], rift["pitch"]), rift["halfLength"]),
            riftAlong=tuple(way[:, 1] * math.cos(roll) + way[:, 0] * math.sin(roll)),
            riftColor=(*rift["color"], rift["width"]),
        )
    body = glsl("nebula", "NEBULA_FRAGMENT")
    body = body.split("const int STEPS", 1)[1]
    body = re.sub(r"\b(lobes|lights|lightColors)\[(\w)\]", r"\1(\2)", body)
    body = re.sub(r"lobeStrength\[(\w)\]", r"lobeStrength(\1).x", body)
    body = body.replace("void main() {", "vec4 nebula(vec3 vDirection, vec3 grain) {")
    body = re.sub(r"hash3\(ivec3\(gl_FragCoord.*?\)\)\)\.x", "hash3(ivec3(grain)).x", body)
    body = body.replace("gl_FragColor =", "return")
    return head + "const int STEPS" + body


def _turn_glsl(m):
    return "vec3 toSky(vec3 v) { return " + " + ".join(f"{vec(m[:, i])} * v.{a}" for i, a in enumerate("xyz")) + "; }\n"


HOLE_REACH = 17.0


def hole_program(center, radius, disc, tilt, roll, time=0.0, steps=420, spin=0.0):
    """The black hole of the last chapter. `center` in pictures space, in the same unit as `radius`;
    tilt 90 sees the disc edge on, roll turns it in the picture."""
    # The normal leans towards the eye by 90 - tilt.
    t, r = math.radians(tilt), math.radians(roll)
    normal = np.array([math.sin(r) * math.sin(t), math.cos(r) * math.sin(t), -math.cos(t)])
    x = unit(np.cross((0, 0, 1), normal))
    head = constants(
        holeCenter=center, holeRadius=float(radius), discX=tuple(x), discY=tuple(normal),
        discZ=tuple(unit(np.cross(x, normal))), discRadii=(disc["inner"], disc["outer"]), discHot=disc["hot"],
        discCool=disc["cool"], discTime=float(time), discPixel=0.0015,
    )  # fmt: skip
    body = glsl("blackHole", "BLACK_HOLE_GLSL")
    body = re.sub(r"^uniform.*$", "", body, flags=re.M)
    # The game reads its streaks from a texture that repeats; here they are worked out in place.
    streaks = """
float streakMap(vec2 at) {
  float turn = at.y * 6.2831853;
  vec3 round = vec3(cos(turn), sin(turn), 0.0) * 1.35;
  return clamp(fbm(vec3(round.xy, at.x * 46.0), 7) * 0.95 + 0.5, 0.0, 1.0);
}
"""
    body = re.sub(r"textureLod\(discMap, (at(?: \* vec2\(4\.0, 3\.0\) \+ 0\.21)?), [^)]*\)\.z", r"streakMap(\1)", body)
    body = body.replace("i < 130", f"i < {steps}").replace("0.1 * (r - 0.8), 0.035, 1.1", "0.045 * (r - 0.8), 0.012, 0.6")
    return head + streaks + body


def sky(chapter, lens, size, look=(0, 0, 0), offset=(7.0, -13.0, 21.0), stars=1.0, hole="", samples=8, changes=None):
    """Nebula and stars as the camera sees them. `look` is the bearing of the picture in the sky of
    the chapter, in degrees: yaw, pitch, roll. Returns light and, in alpha, how clear the sky is."""
    system = spec(chapter)
    total = 0
    star_glsl = glsl("stars", "STARS_GLSL")
    pixel = 2 * lens.tan / size[1]
    program = _nebula_program(chapter, offset, changes or {})
    for i in range(samples):
        # Every pass looks through another corner of each pixel and starts its march elsewhere.
        dx, dy = ((i + 0.5) / samples - 0.5) / size[0], ((i * 0.618 + 0.3) % 1 - 0.5) / size[1]
        source = noise() + star_glsl + program + lens.glsl() + _turn_glsl(turned(*look)) + hole + f"""
vec4 paint(vec2 at) {{
  vec3 ray = rayAt(at + vec2({number(dx)}, {number(dy)}));
  vec4 front = vec4(0.0, 0.0, 0.0, 1.0);
  {"front = lookAtHole(vec3(0.0), ray);" if hole else ""}
  vec3 d = toSky(ray);
  vec4 gas = nebula(d, vec3(at * vec2({size[0]}.0, {size[1]}.0), {i}.0));
  vec3 back = gas.rgb + starField(d, {number(stars * system["nebula"]["stars"])}, {number(pixel * 0.55)}) * gas.a * gas.a;
  return vec4(front.rgb + back * front.a, gas.a * front.a);
}}"""
        total = total + run(source, size, tiles=6 if hole else 3)
    return total / samples


def surroundings(chapter, size=(768, 384), look=(0, 0, 0), offset=(7.0, -13.0, 21.0), lamps=(), changes=None):
    """The same sky all around, for reflections and soft light: a picture for the world of Blender.
    `lamps` are soft lights in it: direction, colour, half width in degrees."""
    glow = "".join(
        f"c += {vec(tuple(color))} * exp(-pow(acos(clamp(dot(ray, {vec(tuple(unit(way)))}), -1.0, 1.0)) / {number(math.radians(wide))}, 2.0));\n"
        for way, color, wide in lamps
    )
    source = noise() + _nebula_program(chapter, offset, changes or {}) + _ROUND + _turn_glsl(turned(*look)) + f"""
vec4 paint(vec2 at) {{
  vec3 ray = rayAt(at);
  vec3 c = nebula(toSky(ray), vec3(at * 4096.0, 1.0)).rgb;
  {glow}
  return vec4(c, 1.0);
}}"""
    return run(source, size)


# --- stars and planets ----------------------------------------------------------------------

STAR_STYLES = {
    # brightness, size of the cells, spots, corona, beams
    "yellow": (6.5, 9.0, 0.7, 2.2, 0.0), "blue": (9.0, 7.0, 0.2, 2.8, 0.0), "red": (3.6, 4.5, 1.0, 1.5, 0.0),
    "whiteDwarf": (16.0, 6.0, 0.0, 4.0, 0.0), "neutron": (26.0, 5.0, 0.0, 6.0, 2.6), "binary": (5.0, 6.0, 0.8, 1.9, 0.0),
}  # fmt: skip


def star(kind, lens, size, at, radius, color, corona=5.0, time=3.0, gain=1.0, beam_axis=None, corona_gain=1.0):
    """A sun in the picture, with its corona. `radius` is half its height as a share of the picture."""
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "star_surface.glsl"), encoding="utf-8") as f:
        body = f.read().split("void main() {", 1)[1]
    brightness, grain, spots, glow, beams = STAR_STYLES[kind]
    way = lens.ray(*at)
    angle = math.atan(2 * radius * lens.tan) * max(way[2], 0.3)
    head = constants(
        center=tuple(way), eye=(0.0, 0.0, 0.0), color=tuple(color), radius=math.sin(angle), extent=math.sin(angle) * corona,
        surface=(brightness * gain, grain, spots, glow * gain * corona_gain), time=float(time), beams=beams * gain,
    )  # fmt: skip
    if beam_axis is not None:
        body = re.sub(r"vec3 axis = .*?;", f"vec3 axis = normalize({vec(tuple(beam_axis))});", body)
    body = re.sub(r"vec3 ray = .*?;", "vec3 ray = rayAt(at);", body, count=1).replace("gl_FragColor =", "return")
    return run(noise() + lens.glsl() + head + "vec4 paint(vec2 at) {" + body, size)


def planet(kind, lens, size, at, radius, sun, sun_color, spin=(20.0, -17.0), turn=0.0, offset=(11.0, 5.0, -8.0),
           rings=None, ambient=(0.02, 0.03, 0.05), samples=4, glow_gain=1.0, detail=1.0, second=None, **changes):  # fmt: skip
    """A planet of the game with its air, clouds and rings, lit from `sun` (a direction in the space
    of the picture). `radius` is a share of the height of the picture. Colour and coverage, alpha
    premultiplied."""
    rules = planet_defaults(kind)
    look = {**rules["palettes"][0], **changes.pop("palette", {})}
    air = {"color": [0.4, 0.6, 1], "density": 0.6, "height": 0.05, "haze": 0.3, **(rules["atmosphere"] or {}),
           **(changes.get("atmosphere") or {})}  # fmt: skip
    has_air = "atmosphere" in changes and changes["atmosphere"] is not None or ("atmosphere" not in changes and rules["atmosphere"])
    clouds = None
    if rules["clouds"] and changes.get("clouds", True) is not None:
        clouds = {**rules["clouds"], **(changes.get("clouds") or {})}
    way = lens.ray(*at)
    angle = math.atan(2 * radius * lens.tan)
    # sin(angle) = radius / distance for a sphere seen whole; closer to it the horizon hides more.
    distance = 1 / math.sin(min(angle, 1.45))
    centre = way * distance
    lean = turned(turn, spin[0], spin[1])
    cities = kind in ("ocean", "desert") and "true" or "false"
    head = constants(
        centre=tuple(centre), localX=tuple(lean[:, 0]), localY=tuple(lean[:, 1]), localZ=tuple(lean[:, 2]), offset=tuple(offset),
        low=tuple(look["low"]), mid=tuple(look["mid"]), high=tuple(look["high"]), accent=tuple(look["accent"]),
        glowColor=tuple(look["glow"]), glowAmount=float(changes.get("glow", rules["glow"])) * glow_gain,
        seaLevel=float(rules["seaLevel"]), craterAmount=float(changes.get("craters", rules["craters"])),
        relief=float(rules["relief"]), toSun=tuple(unit(sun)), sunColor=tuple(sun_color), ambient=tuple(ambient),
        cloudLook=(*(clouds or {"color": (1, 1, 1)})["color"], (clouds or {"coverage": 0.0})["coverage"]), DETAIL=float(detail),
        air=(*air["color"], air["density"] if has_air else 0.0), airShape=(air["height"], air["haze"]),
        toSecond=tuple(unit(second[0] if second else (0, 1, 0))), secondColor=tuple(second[1] if second else (0, 0, 0)),
    )  # fmt: skip
    if rings:
        tilt = rings.get("normal")
        normal = unit(tilt) if tilt is not None else lean[:, 1]
        head += "#define RINGS\n" + constants(
            ringNormal=tuple(normal), ringRadii=(rings["inner"], rings["outer"]), ringColor=tuple(rings["color"]),
            ringTint=tuple(rings["tint"]), ringOpacity=float(rings["opacity"]),
        )
    crater_code = glsl("planetBake", "HEIGHT_HEAD").split("uniform float craterAmount;")[1].split("/** Splits")[0]
    atmosphere = re.sub(r"^uniform.*$", "", glsl("atmosphere", "ATMOSPHERE_GLSL"), flags=re.M)
    body = head + crater_code + atmosphere + """
vec3 ground(vec3 d) {
  float height = 0.5, a = 0.0, b = 0.0;
  %s
  return vec3(clamp(height, 0.0, 0.999), a, b);
}
float cloudRaw(vec3 d) {
  float cloud = 0.0, latitude = abs(d.y);
  %s
  return cloud;
}
float cover(float raw) { return smoothstep(0.92 - cloudLook.a, 1.4 - cloudLook.a, raw); }
vec3 toLocal(vec3 v) { return vec3(dot(v, localX), dot(v, localY), dot(v, localZ)); }
float gloss(vec3 n, vec3 v, vec3 l, float rough) {
  vec3 h = normalize(l + v);
  float a2 = pow(rough, 4.0), nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 0.05);
  float q = nh * nh * (a2 - 1.0) + 1.0, k = rough * rough * 0.5;
  return a2 / (3.14159 * q * q) * 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k)) * nl;
}
#ifdef RINGS
vec3 ringProfile(float s) {
  float broad = noise(vec3(s * 7.0, 3.1, 0.5)) + 0.6 * noise(vec3(s * 19.0, 8.1, 0.5)) + 0.5 * noise(vec3(s * 47.0, 1.7, 0.5));
  float fine = noise(vec3(s * 131.0, 2.2, 0.5)) * 0.5 + noise(vec3(s * 330.0, 6.2, 0.5)) * 0.4;
  float gap = 1.0 - 0.96 * exp(-pow((s - 0.63) / 0.022, 2.0)) - 0.7 * exp(-pow((s - 0.27) / 0.009, 2.0));
  float d = clamp(0.62 + broad * 0.75 + fine * 0.55, 0.03, 1.0) * gap;
  d *= smoothstep(0.0, 0.05, s) * smoothstep(1.0, 0.9, s);
  return vec3(d, clamp(0.5 + broad * 0.9, 0.0, 1.0), clamp(0.5 + fine, 0.0, 1.0));
}
vec4 ringLight(vec3 at, vec3 ray) {
  vec3 rel = at - centre;
  float r = length(rel), s = (r - ringRadii.x) / (ringRadii.y - ringRadii.x);
  if (s < 0.0 || s > 1.0) return vec4(0.0);
  vec3 p = ringProfile(s);
  float slant = abs(dot(ray, ringNormal));
  float alpha = 1.0 - pow(1.0 - min(p.x * ringOpacity, 0.985), 1.0 / max(slant, 0.12) * 0.55 + 0.45);
  float side = dot(-ray, ringNormal) * dot(toSun, ringNormal), mu = dot(ray, toSun);
  float lit = (side > 0.0 ? 0.6 + 0.4 * max(-mu, 0.0) : mix(0.42, 0.12, p.x)) + pow(max(mu, 0.0), 6.0) * 2.2 * (1.0 - p.x * 0.6);
  float along = dot(rel, toSun), miss = length(rel - toSun * along);
  float shade = along < 0.0 ? smoothstep(0.985, 1.02, miss) : 1.0;
  vec3 light = mix(ringColor, ringTint, p.y) * (0.75 + 0.5 * p.z) * (sunColor * lit * shade * 0.8 + 0.012);
  return vec4(light * alpha, alpha);
}
#endif
vec4 globe(vec3 ray, float pixel) {
  vec3 o = -centre;
  vec2 hit = crossSphere(o, ray, 1.0);
  vec2 shell = crossSphere(o, ray, 1.0 + airShape.x);
  vec4 result = vec4(0.0);
  vec3 through = vec3(1.0);
  bool isGround = hit.y > hit.x && hit.x > 0.0;
#ifdef RINGS
  float ringAt = dot(centre, ringNormal) / dot(ray, ringNormal);
  vec4 ringColor_ = ringAt > 0.0 ? ringLight(ray * ringAt, ray) : vec4(0.0);
#endif
  if (isGround) {
    vec3 up = normalize(ray * hit.x - centre), v = -ray, d = toLocal(up);
    float texel = max(pixel * hit.x / max(dot(up, v), 0.15) * 0.8, 0.0004);
    vec3 raw = ground(d);
    float h = raw.x, a = raw.y, b = raw.z;
    vec3 east = normalize(cross(abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), d)), north = cross(d, east);
    float du = ground(normalize(d + east * texel)).x - ground(normalize(d - east * texel)).x;
    float dv = ground(normalize(d + north * texel)).x - ground(normalize(d - north * texel)).x;
    vec3 gradient = (east * du + north * dv) * relief * 3.4 / (2.0 * texel) * DETAIL;
    float wide = 0.012;
    float around = (ground(normalize(d + east * wide)).x + ground(normalize(d - east * wide)).x
      + ground(normalize(d + north * wide)).x + ground(normalize(d - north * wide)).x) * 0.25;
    float open = clamp(0.72 + (h - around) * 26.0, 0.0, 1.0);
    float slope = length(gradient), latitude = abs(d.y), roughness = 0.9, liquid = 0.0, glow = %s;
    vec3 color = mid;
    {%s}
    vec3 albedo = clamp(color * mix(0.55, 1.12, open), 0.0, 1.0);
    gradient *= 1.0 - liquid;
    vec3 n = normalize(d - gradient);
    n = normalize(localX * n.x + localY * n.y + localZ * n.z);
    float rise = dot(up, toSun), day = smoothstep(-0.06, 0.09, rise);
    vec3 sun = sunColor;
    if (air.a > 0.0) sun *= sunThroughAir(rise);
#ifdef RINGS
    float along = -dot(up, ringNormal) / dot(toSun, ringNormal);
    if (along > 0.0) {
      float s = (length(up + toSun * along) - ringRadii.x) / (ringRadii.y - ringRadii.x);
      if (s > 0.0 && s < 1.0) sun *= 1.0 - ringProfile(s).x * ringOpacity * 0.85;
    }
#endif
    float covered = 0.0;
    vec3 localSun = toLocal(toSun), localView = toLocal(v), flatSun = localSun - d * dot(localSun, d);
    vec3 cloudPoint = normalize(d + localView * (0.009 / max(dot(d, localView), 0.18)));
    if (cloudLook.a > 0.0) {
      float torn = cloudRaw(cloudPoint) + 0.1 * fbm(cloudPoint * 90.0, 5);
      covered = smoothstep(0.96 - cloudLook.a, 1.36 - cloudLook.a, torn);
      sun *= 1.0 - cover(cloudRaw(normalize(d + flatSun * 0.016 / max(rise, 0.25)))) * 0.72;
    }
    float rough = mix(1.0, 0.72 + 0.28 * pow(max(1.0 - dot(n, v), 0.0), 2.0), roughness);
    color = albedo * (sun * max(dot(n, toSun), 0.0) * day * rough * mix(0.6, 1.0, open) + ambient * open * 2.6);
    color += albedo * secondColor * max(dot(n, toSecond), 0.0) * smoothstep(-0.06, 0.09, dot(up, toSecond)) * open;
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0), shine = max(liquid, smoothstep(0.55, 0.2, roughness) * 0.4);
    color += sun * gloss(n, v, toSun, roughness) * day * mix(0.04, 0.35 + fresnel, shine) * 3.0;
    color += ambient * fresnel * shine;
    %s
    if (covered > 0.003) {
      float toward = cover(cloudRaw(normalize(cloudPoint + flatSun * 0.007)));
      float shade = clamp(1.0 - (toward - covered) * 0.9 - covered * 0.12, 0.25, 1.15);
      vec3 sunOnCloud = sunColor * (air.a > 0.0 ? sunThroughAir(rise + 0.03) : vec3(1.0));
      float lit = smoothstep(-0.12, 0.35, rise) * (0.35 + 0.65 * max(rise, 0.0));
      color = mix(color, cloudLook.rgb * (sunOnCloud * lit * shade * 0.85 + ambient * 0.8), covered * 0.94);
    }
    result = vec4(color, 1.0);
    if (air.a > 0.0) {
      vec3 light = airLight(o, ray, max(shell.x, 0.0), hit.x, toSun, sunColor, 12, through);
      result.rgb = result.rgb * through + light;
    }
  } else if (air.a > 0.0 && shell.y > shell.x && shell.y > 0.0) {
    vec3 light = airLight(o, ray, max(shell.x, 0.0), shell.y, toSun, sunColor, 20, through);
    result = vec4(light, 1.0 - dot(through, vec3(0.3333)));
  }
#ifdef RINGS
  if (ringAt > 0.0) {
    bool isInFront = !isGround || ringAt < hit.x;
    if (isInFront && isGround) result = ringColor_ + result * (1.0 - ringColor_.a);
    else if (!isGround) result = ringAt < dot(centre, ray) ? ringColor_ + result * (1.0 - ringColor_.a) : result + ringColor_ * (1.0 - result.a);
  }
#endif
  return result;
}
""" % (
        branch("planetBake", "HEIGHT_BODY", kind), branch("planetBake", "CLOUD_BODY", kind), "a" if kind == "lava" else "0.0",
        branch("planetBake", "COLOR_BODY", kind), _GLOWS.get(kind, _GLOWS["cities"] if cities == "true" else _GLOWS["life"]),
    )  # fmt: skip
    total = 0
    pixel = number(2 * lens.tan / size[1])
    for i in range(samples):
        dx, dy = ((i + 0.5) / samples - 0.5) / size[0], ((i * 0.618 + 0.3) % 1 - 0.5) / size[1]
        source = noise() + lens.glsl() + body + f"vec4 paint(vec2 at) {{ return globe(rayAt(at + vec2({number(dx)}, {number(dy)})), {pixel}); }}"
        total = total + run(source, size, tiles=8)
    return total / samples


_GLOWS = {
    "lava": """{
      float heat = clamp(glow * 1.05, 0.0, 1.0), flicker = 0.88 + 0.24 * noise(d * 40.0);
      vec3 melt = glowColor * pow(heat, 1.5) * 3.8 + vec3(1.0, 0.6, 0.18) * smoothstep(0.5, 1.0, heat) * 2.6;
      color += melt * glowAmount * flicker;
    }""",
    "cities": "color += glowColor * glow * glow * smoothstep(0.07, -0.1, rise) * glowAmount * 5.0;",
    "life": """color += glowColor * pow(max(glow, 0.0), 1.5) * glowAmount * mix(0.35, 1.0, smoothstep(0.25, -0.1, rise))
      * (0.75 + 0.35 * noise(d * 7.0)) * 1.9;""",
    "gasGiant": "",
}


def over(front, back):
    """Lays a premultiplied picture over another one."""
    out = back.copy()
    out[..., :3] = front[..., :3] + back[..., :3] * (1 - front[..., 3:4])
    out[..., 3:4] = back[..., 3:4] * (1 - front[..., 3:4])
    return out


# --- fire, smoke and clouds, painted once and hung into the scene as pictures ----------------

_BILLOW = """
float billow(vec3 p, int octaves) {
  float sum = 0.0, size = 0.5;
  for (int i = 0; i < octaves; i++) { sum += size * abs(noise(p)) * 1.7; p = OCTAVE * p + 5.7; size *= 0.52; }
  return sum;
}
"""


def fireball(size=768, seed=1.0, age=0.35, light=(0.3, 0.6, -0.7), light_color=(1.0, 0.9, 0.8), smoke=(0.07, 0.06, 0.055),
             stretch=(1.0, 1.0, 1.0), hot=(1.0, 0.70, 0.36), warm=(1.0, 0.25, 0.030), power=1.0):  # fmt: skip
    """An explosion: billows of soot with fire in the gaps. `age` 0 is the white flash, 1 cold smoke."""
    head = constants(SEED=float(seed), AGE=float(age), toLight=tuple(unit(light)), lightColor=tuple(light_color), soot=tuple(smoke),
                     squeeze=tuple(stretch), hotColor=tuple(hot), warmColor=tuple(warm), POWER=float(power))  # fmt: skip
    source = noise() + _BILLOW + head + """
vec2 fireAt(vec3 p) {
  vec3 w = warp3(p * 1.9 + SEED * 7.3, 5);
  vec3 q = p + w * 0.30;
  float r = length(q * squeeze);
  // Lobes of the blast, billows on the lobes, and curls on the billows.
  float lobes = billow(q * 1.7 + SEED * 3.1, 3);
  float b = billow(q * 4.3 + w * 0.8 - SEED * 1.7, 6);
  float reach = 0.40 + 0.55 * lobes + 0.42 * b;
  float dens = smoothstep(0.0, 0.12, reach - r);
  // Creases between the billows let the fire show, and so does the middle.
  float crease = smoothstep(0.34, 0.06, b) * 0.6 + smoothstep(0.36, 0.08, lobes) * 0.5;
  float deep = smoothstep(0.80, 0.05, r);
  float heat = crease * 0.75 + deep * 0.95 + fbm(q * 5.2 - SEED, 6) * 0.95 + 0.34 - AGE * 1.45;
  return vec2(dens, heat);
}
vec4 paint(vec2 at) {
  vec2 s = vec2(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0) * 1.12;
  if (dot(s, s) > 1.35) return vec4(0.0);
  float jitter = hash3(ivec3(vec3(at * 4096.0, 5.0))).x;
  const int N = 110;
  float dt = 2.2 / float(N), T = 1.0;
  vec3 light = vec3(0.0);
  for (int i = 0; i < N; i++) {
    vec3 p = vec3(s, -1.1 + (float(i) + jitter) * dt);
    vec2 f = fireAt(p);
    if (f.x < 0.004) continue;
    float shade = exp(-2.6 * (fireAt(p + toLight * 0.11).x + 0.8 * fireAt(p + toLight * 0.3).x));
    float heat = clamp(f.y, 0.0, 1.4);
    vec3 fire = warmColor * (0.22 * smoothstep(0.1, 0.4, heat) + 2.1 * smoothstep(0.32, 0.8, heat));
    fire = mix(fire, hotColor * 7.0, smoothstep(0.68, 1.3, heat));
    // The glow of the fire on the soot around it.
    vec3 body = soot * (lightColor * shade * 2.4 + 0.10) + warmColor * 0.16 * smoothstep(0.9, 0.2, length(p)) * (1.0 - AGE * 0.8);
    float a = 1.0 - exp(-f.x * 15.0 * dt);
    light += T * a * (body + fire * POWER);
    T *= 1.0 - a;
    if (T < 0.01) break;
  }
  float edge = smoothstep(1.3, 0.95, dot(s, s));
  return vec4(light * edge, (1.0 - T) * edge);
}"""
    return run_finer(source, (size, size), tiles=6)


def cloud(size=(1024, 640), seed=1.0, light=(0.4, 0.7, -0.4), light_color=(1.0, 1.0, 1.0), albedo=(0.6, 0.65, 0.7), ambient=(0.05, 0.06, 0.08),
          density=1.0, coverage=0.5, detail=1.0, wisps=0.35, thickness=0.5, glow=None):  # fmt: skip
    """A bank of gas or dust that fades out towards the edges of its picture."""
    aspect = size[0] / size[1]
    inner = glow or ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), 0.3)
    head = constants(SEED=float(seed), toLight=tuple(unit(light)), lightColor=tuple(light_color), body=tuple(albedo), dim=tuple(ambient),
                     DENSE=float(density), COVER=float(coverage), DETAIL=float(detail), WISPS=float(wisps), DEEP=float(thickness), ASPECT=aspect,
                     glowAt=tuple(inner[0]), glowColor=tuple(inner[1]), GLOWSIZE=float(inner[2]))  # fmt: skip
    source = noise() + _BILLOW + head + """
float gasAt(vec3 p) {
  vec3 q = p * 1.35 * DETAIL + SEED * 9.1;
  vec3 w = warp3(q * 0.8, 3);
  q += w * 0.85;
  float b = mix(billow(q * 1.25, 7) * 1.15, ridged(q * 0.9 + 4.0, 7) * 0.75, WISPS) + fbm(q * 0.6, 3) * 0.5;
  vec3 e = vec3(p.x / ASPECT, p.y, p.z / DEEP);
  float fall = 1.0 - smoothstep(0.15, 0.98, length(e) + 0.22 * w.x);
  return smoothstep(0.75 - COVER * 0.75, 1.05 - COVER * 0.45, b * (0.35 + 0.65 * fall) + fall * 0.28) * fall;
}
vec4 paint(vec2 at) {
  vec2 s = vec2((at.x * 2.0 - 1.0) * ASPECT, 1.0 - at.y * 2.0);
  float jitter = hash3(ivec3(vec3(at * 4096.0, 3.0))).x;
  const int N = 56;
  float dt = 2.0 * DEEP / float(N), T = 1.0;
  vec3 light = vec3(0.0);
  for (int i = 0; i < N; i++) {
    vec3 p = vec3(s, -DEEP + (float(i) + jitter) * dt);
    float g = gasAt(p);
    if (g < 0.004) continue;
    float shade = exp(-DENSE * 2.2 * (gasAt(p + toLight * 0.10) * 0.5 + gasAt(p + toLight * 0.27)));
    vec3 lit = body * (lightColor * shade + dim);
    vec3 off = p - glowAt;
    lit += glowColor * exp(-dot(off, off) / (GLOWSIZE * GLOWSIZE));
    float a = 1.0 - exp(-g * DENSE * 5.0 * dt / DEEP);
    light += T * a * lit;
    T *= 1.0 - a;
    if (T < 0.01) break;
  }
  // A long, round fade: where the bank is thick, a short one shows as an edge.
  vec2 rim = abs(vec2(s.x / ASPECT, s.y));
  float edge = smoothstep(1.0, 0.35, pow(pow(rim.x, 3.0) + pow(rim.y, 3.0), 1.0 / 3.0));
  return vec4(light * edge, (1.0 - T) * edge);
}"""
    return run_finer(source, size, tiles=6)


def fire_front(size=(1280, 720), seed=1.0, way=(-0.9, 0.1, -0.4), at=0.0, hot=(1.0, 0.62, 0.26), warm=(1.0, 0.19, 0.018), bend=0.25, scale=1.0, soot=0.05):
    """A wall of fire that rolls along `way`; `at` moves its front that far across the picture.
    Behind the front the picture is white hot, in front of it single tongues lick ahead."""
    aspect = size[0] / size[1]
    head = constants(SEED=float(seed), WAY=tuple(unit(way)), AT=float(at), hotColor=tuple(hot), warmColor=tuple(warm), BEND=float(bend),
                     ASPECT=aspect, SCALE=float(scale), SOOT=float(soot))  # fmt: skip
    source = noise() + _BILLOW + head + """
vec2 fireAt(vec3 p) {
  vec3 q = p * SCALE;
  vec3 w = warp3(q * 1.3 + SEED * 7.3, 5);
  // Drawn out along the way it rolls.
  q -= WAY * dot(q, WAY) * 0.45;
  q += w * 0.34;
  float lobes = billow(q * 1.2 + SEED * 3.1, 4), b = billow(q * 3.6 + w * 0.7 - SEED, 6);
  vec3 across = p - WAY * dot(p, WAY);
  float ahead = dot(p, WAY) - AT + dot(across, across) * BEND - lobes * 0.85 - b * 0.35 + 0.42;
  float dens = smoothstep(0.02, -0.12, ahead);
  float heat = smoothstep(0.1, -1.5, ahead) * 0.95 + smoothstep(0.30, 0.06, b) * 0.55 + fbm(q * 4.6 - SEED, 6) * 1.15 + 0.10;
  return vec2(dens, heat);
}
vec4 paint(vec2 at) {
  vec2 s = vec2((at.x * 2.0 - 1.0) * ASPECT, 1.0 - at.y * 2.0);
  float jitter = hash3(ivec3(vec3(at * 4096.0, 9.0))).x;
  const int N = 100;
  float dt = 2.4 / float(N), T = 1.0;
  vec3 light = vec3(0.0);
  for (int i = 0; i < N; i++) {
    vec3 p = vec3(s, -1.2 + (float(i) + jitter) * dt);
    vec2 f = fireAt(p);
    if (f.x < 0.004) continue;
    float heat = clamp(f.y, 0.0, 1.5);
    vec3 fire = warmColor * (0.15 * smoothstep(0.05, 0.35, heat) + 1.7 * smoothstep(0.3, 0.8, heat));
    fire = mix(fire, hotColor * 9.0, smoothstep(0.80, 1.5, heat));
    float a = 1.0 - exp(-f.x * 16.0 * dt);
    light += T * a * (fire + warmColor * SOOT);
    T *= 1.0 - a;
    if (T < 0.01) break;
  }
  return vec4(light, 1.0 - T);
}"""
    return run_finer(source, size, tiles=8)


def vortex(size=768, seed=1.0, glow=(1.0, 0.62, 0.24), deep=(0.02, 0.10, 0.12), far=(0.10, 0.45, 0.50), turns=2.6):
    """The mouth of a portal: another sky behind it that winds itself up towards the middle."""
    head = constants(SEED=float(seed), glowColor=tuple(glow), deepColor=tuple(deep), farColor=tuple(far), TURNS=float(turns))
    source = noise() + _BILLOW + head + """
vec4 paint(vec2 at) {
  vec2 s = vec2(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0);
  float r = length(s);
  if (r > 1.0) return vec4(0.0);
  float a = atan(s.y, s.x) + TURNS * log(r + 0.08);
  vec3 q = vec3(cos(a), sin(a), 0.0) * (0.5 + r * 0.9) + vec3(0.0, 0.0, SEED * 5.0 - log(r + 0.05) * 0.8);
  float gas = fbm(q * 1.9 + warp3(q * 1.1, 3) * 0.5, 7) * 0.5 + 0.5;
  float thread_ = ridged(q * 2.3 + 3.0, 6);
  vec3 c = mix(deepColor, farColor, smoothstep(0.35, 0.85, gas)) * (0.35 + 1.2 * r);
  c += farColor * pow(thread_, 3.0) * 1.6;
  // Bright towards the rim, where space folds over, and a spark of the other side in the middle.
  c += glowColor * (pow(r, 9.0) * (1.2 + 2.6 * thread_) + smoothstep(0.985, 1.0, r) * 3.0);
  c += mix(farColor, vec3(1.0), 0.6) * exp(-r * r * 26.0) * 3.2;
  float edge = smoothstep(1.0, 0.985, r);
  return vec4(c * edge, edge);
}"""
    return run_finer(source, (size, size), tiles=2)


def tear(size=(700, 1280), seed=1.0, glow=(0.36, 0.55, 1.0), inside=(0.05, 0.20, 0.24), width=0.16, hot=1.0):
    """A crack in space from the top of the picture to the bottom: jagged lips of light, and another
    place behind them."""
    aspect = size[0] / size[1]
    head = constants(SEED=float(seed), glowColor=tuple(glow), insideColor=tuple(inside), WIDE=float(width), ASPECT=aspect, HOT=float(hot))
    source = noise() + _BILLOW + head + """
vec4 paint(vec2 at) {
  float y = 1.0 - at.y * 2.0;
  float x = (at.x * 2.0 - 1.0) * ASPECT;
  float taper = pow(max(1.0 - y * y, 0.0), 0.75);
  float bend = fbm(vec3(y * 1.4, SEED, 4.0), 6) * 0.30 + fbm(vec3(y * 6.0, SEED, 9.0), 4) * 0.07;
  float off = x - bend * taper;
  float left = WIDE * taper * (0.30 + 2.2 * abs(fbm(vec3(y * 2.6, 2.0, SEED), 7)));
  float right = WIDE * taper * (0.30 + 2.2 * abs(fbm(vec3(y * 2.9, 31.0, SEED), 7)));
  float d = off > 0.0 ? off - right : -off - left;
  d += fbm(vec3(x * 7.0, y * 7.0, SEED), 6) * 0.05 * taper;
  float open = smoothstep(0.004, -0.004, d) * step(0.001, taper);
  vec3 q = vec3(x * 2.2, y * 2.2, SEED);
  float gas = fbm(q + warp3(q, 4) * 0.8, 7) * 0.5 + 0.5;
  vec3 far = insideColor * (0.25 + 3.4 * pow(gas, 3.0)) + glowColor * exp(d * 30.0) * 0.8;
  float heat = 0.4 + 0.9 * smoothstep(-0.2, 0.4, fbm(vec3(x * 9.0, y * 9.0, 3.0), 5));
  float lips = exp(-abs(d) / 0.0065) * heat * smoothstep(0.0, 0.2, taper);
  float branch = abs(fbm(vec3(x * 3.4, y * 3.4, SEED + 5.0) + 0.6 * warp3(q, 3), 6));
  float cracks = smoothstep(0.020, 0.0, branch) * exp(-max(d, 0.0) / 0.12) * taper;
  float halo = exp(-max(d, 0.0) / 0.10) * taper;
  float smoke = 0.45 + fbm(vec3(x * 5.0, y * 5.0, 8.0) + warp3(q, 3), 6);
  vec3 c = far * open + (mix(glowColor, vec3(1.0), 0.5) * lips * 9.0 + glowColor * (cracks * 2.6 * (1.0 - open) + halo * max(smoke, 0.0) * 0.5 * (1.0 - open))) * HOT;
  vec2 rim = smoothstep(vec2(1.0), vec2(0.75), abs(vec2(x / ASPECT, y)));
  return vec4(c * rim.x, open);
}"""
    return run_finer(source, size, tiles=3)


def well(size=768, disc=None, tilt=74.0, roll=-20.0, seed=3.0, tint=None, distance=9.0):
    """A small hole with a thread of matter around it, for the wells that Eclipse and her anchors hold."""
    disc = disc or {"inner": 2.1, "outer": 5.4, "hot": (0.75, 0.90, 1.0), "cool": (0.10, 0.34, 1.0)}
    lens = Lens(2 * math.degrees(math.atan(6.2 / distance)), 1.0)
    source = noise() + lens.glsl() + hole_program((0, 0, distance), 1.0, disc, tilt, roll, time=seed * 11) + f"""
vec4 paint(vec2 at) {{
  vec3 ray = rayAt(at);
  vec4 hole = lookAtHole(vec3(0.0), ray);
  vec2 s = at * 2.0 - 1.0;
  float edge = smoothstep(1.0, 0.8, length(s));
  return vec4(hole.rgb * edge * {vec(tint or (1.0, 1.0, 1.0))}, (1.0 - hole.w) * edge);
}}"""
    return run_finer(source, (size, size), tiles=4)


def galaxy(lens, size, at, radius, tilt=62.0, roll=-24.0, seed=4.0, gain=1.0):
    """A whole spiral galaxy, for the mode without an end. `radius` is a share of the height."""
    head = constants(SEED=float(seed), CENTRE=(float(at[0]), float(at[1])), R=float(radius), ASPECT=lens.aspect, SQUEEZE=math.cos(math.radians(tilt)),
                     TURN=math.radians(roll), GAIN=float(gain))  # fmt: skip
    source = noise() + _BILLOW + head + """
vec4 paint(vec2 at) {
  vec2 s = vec2((at.x - CENTRE.x) * ASPECT, CENTRE.y - at.y) / R;
  s = vec2(s.x * cos(TURN) + s.y * sin(TURN), -s.x * sin(TURN) + s.y * cos(TURN));
  vec2 p = vec2(s.x, s.y / SQUEEZE);
  float r = length(p);
  if (r > 1.6) return vec4(0.0);
  float a = r > 1e-4 ? atan(p.y, p.x) : 0.0;
  vec3 q = vec3(p * 2.6, SEED);
  vec3 w = warp3(q, 4);
  float phase = 2.0 * (a - 2.7 * log(r + 0.06)) + w.x * 1.7;
  float arms = pow(max(0.5 + 0.5 * cos(phase), 0.0), 1.7);
  float disc = exp(-r * r * 3.4);
  float gas = fbm(q * 2.6 + w * 0.9, 8) * 0.5 + 0.5;
  float dust = smoothstep(0.50, 0.72, fbm(q * 3.1 - w, 8) * 0.5 + 0.5 + 0.16 * cos(phase + 1.1)) * smoothstep(0.08, 0.25, r);
  vec3 c = mix(vec3(0.16, 0.26, 0.62), vec3(0.62, 0.50, 0.42), exp(-r * 4.0)) * disc * (0.10 + 2.6 * arms * gas * gas);
  c += vec3(0.95, 0.30, 0.42) * pow(smoothstep(0.62, 0.95, noise(q * 9.0) + 0.45 * arms), 2.0) * disc * arms * 0.9;
  c += vec3(0.60, 0.75, 1.0) * pow(max(noise(q * 34.0), 0.0) * 1.7, 6.0) * disc * (0.4 + arms) * 1.6;
  c *= 1.0 - dust * 0.86;
  float core = length(vec2(s.x, s.y / mix(SQUEEZE, 1.0, 0.55)));
  c += vec3(1.0, 0.78, 0.52) * (exp(-core * core * 160.0) * 2.2 + exp(-core * 10.0) * 0.55) * (1.0 - dust * 0.5);
  return vec4(max(c, vec3(0.0)) * GAIN, 0.0);
}"""
    return run(source, size, tiles=3)
