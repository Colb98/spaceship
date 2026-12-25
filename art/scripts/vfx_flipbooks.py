"""Simulates explosions and smoke with Mantaflow and packs them into flipbook sheets.

    blender --background --factory-startup --python art/scripts/vfx_flipbooks.py -- \
        [--only fireball_a,fireball_b,smoke_a] [--res 128] [--work <folder>] [--reuse]

Every effect becomes one greyscale WebP, 2048 x 10240, with eight channels side by side:

    rows    0- 8191  four sheets of 2048 px: heat, opacity, light (mean), light (front - back)
    rows 8192-10239  four sheets of 1024 px, 2 x 2: light (right - left), light (up - down),
                     motion x, motion y

Greyscale planes compress far better than colour channels, which WebP stores at half
resolution and mixes with each other. `src/vfx/flipbooks.ts` puts them back together.

A sheet is 8 x 8 frames, read left to right and top to bottom. The visible area grows with the
fire (`crop_at`), so the small first frames use the whole tile as well. The simulation has no
gravity: in space nothing rises.
"""

import argparse
import math
import os
import random
import shutil
import sys
import time

import bmesh
import bpy
import numpy as np
import openvdb
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets', 'textures', 'vfx')

GRID = 8
FRAMES = GRID * GRID
TILE = 256
DOMAIN = 4.0
FPS = 30
# Tile i shows simulation frame 1 + (last - 1) * (i / 63) ** TIME_POWER: the first moments of an
# explosion change fastest and get most of the tiles.
TIME_POWER = 1.2
# Half width of the visible area as a share of the domain, see crop_at. Shared with the shader.
CROP_START = 0.36
CROP_RATE = 3.4
# Motion stored as white or black, in tiles per flipbook frame. Shared with the shader.
MOTION_RANGE = 0.08
# Grid cells that visible smoke moves per simulation frame and unit of velocity. Measured: this
# value makes a warped frame match the next one best.
CELLS_PER_VELOCITY = 0.042

EFFECTS = {
    # A fat, rolling fuel explosion with many lobes.
    'fireball_a': dict(
        seed=3, blobs=44, core=0.13, size=(0.08, 0.16), reach=(0.3, 0.5), shrink=0.45,
        jitter=0.14, emit=8, last=66, fuel=2.4, density=0.9, vorticity=0.34,
        flame_vorticity=0.7, burning=0.24, flame_smoke=1.5, noise=1.4, kind='BOTH',
        extinction=30.0, light=0.42),
    # Ragged: uneven jets that tear away from the core.
    'fireball_b': dict(
        seed=17, blobs=26, core=0.1, size=(0.06, 0.15), reach=(0.14, 0.66), shrink=0.35,
        jitter=0.45, emit=6, last=62, fuel=2.8, density=0.8, vorticity=0.5,
        flame_vorticity=0.95, burning=0.28, flame_smoke=1.3, noise=1.7, kind='BOTH',
        extinction=30.0, light=0.42),
    # A soft puff for trails, dust and what is left after a fire.
    'smoke_a': dict(
        seed=29, blobs=26, core=0.16, size=(0.1, 0.22), reach=(0.24, 0.42), shrink=0.7,
        jitter=0.3, emit=6, last=70, fuel=0.0, density=1.0, vorticity=0.3,
        flame_vorticity=0.0, burning=0.5, flame_smoke=1.0, noise=1.3, kind='SMOKE',
        extinction=20.0, light=0.42),
}


def crop_at(x):
    """Half width of the visible area at flipbook time x in 0..1, as a share of the domain."""
    grown = (1 - math.exp(-CROP_RATE * x)) / (1 - math.exp(-CROP_RATE))
    return CROP_START + (1 - CROP_START) * grown


def sim_frame(tile, last):
    return 1 + (last - 1) * (tile / (FRAMES - 1)) ** TIME_POWER


def build_source(spec):
    """Blobs that shoot outwards and slow down: their speed is what drives the fluid."""
    rnd = random.Random(spec['seed'])
    ball = bmesh.new()
    bmesh.ops.create_icosphere(ball, subdivisions=2, radius=1)
    points = [v.co.copy() for v in ball.verts]
    triangles = [[v.index for v in face.verts] for face in ball.faces]
    start, end, faces = [], [], []
    count = spec['blobs']
    for i in range(count):
        z = 1 - 2 * (i + 0.5) / count
        around = i * 2.39996
        flat = math.sqrt(1 - z * z)
        away = Vector((flat * math.cos(around), flat * math.sin(around), z))
        away += Vector([rnd.gauss(0, spec['jitter']) for _ in range(3)])
        away.normalize()
        radius = rnd.uniform(*spec['size'])
        low, high = spec['reach']
        reach = low + (high - low) * rnd.random() ** 1.3
        base = len(start)
        start += [away * spec['core'] + p * radius for p in points]
        end += [away * reach + p * radius * spec['shrink'] for p in points]
        faces += [[base + index for index in face] for face in triangles]
    mesh = bpy.data.meshes.new('source')
    mesh.from_pydata(start, [], faces)
    source = bpy.data.objects.new('source', mesh)
    bpy.context.scene.collection.objects.link(source)
    source.shape_key_add(name='Basis')
    out = source.shape_key_add(name='out')
    for i, point in enumerate(end):
        out.data[i].co = point
    emit = spec['emit']
    for step in range(emit + 1):
        out.value = 1 - (1 - step / emit) ** 2.4
        out.keyframe_insert('value', frame=1 + step)

    modifier = source.modifiers.new('fluid', 'FLUID')
    modifier.fluid_type = 'FLOW'
    flow = modifier.flow_settings
    flow.flow_type = spec['kind']
    flow.flow_behavior = 'INFLOW'
    flow.density = spec['density']
    flow.temperature = 2.0
    flow.fuel_amount = spec['fuel']
    flow.use_initial_velocity = True
    flow.velocity_factor = 1.0
    flow.subframes = 4
    flow.surface_distance = 0.8
    flow.use_inflow = True
    flow.keyframe_insert('use_inflow', frame=1)
    flow.keyframe_insert('use_inflow', frame=emit)
    flow.use_inflow = False
    flow.keyframe_insert('use_inflow', frame=emit + 1)


def simulate(spec, resolution, folder):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.use_gravity = False
    scene.frame_start, scene.frame_end = 1, spec['last']
    scene.render.fps = FPS
    build_source(spec)

    bpy.ops.mesh.primitive_cube_add(size=DOMAIN)
    domain = bpy.context.object
    modifier = domain.modifiers.new('fluid', 'FLUID')
    modifier.fluid_type = 'DOMAIN'
    gas = modifier.domain_settings
    gas.domain_type = 'GAS'
    gas.resolution_max = resolution
    gas.cache_directory = folder
    gas.cache_type = 'ALL'
    gas.cache_frame_start, gas.cache_frame_end = 1, spec['last']
    gas.cache_data_format = 'OPENVDB'
    gas.openvdb_data_depth = '16'
    for side in ('front', 'back', 'left', 'right', 'top', 'bottom'):
        setattr(gas, f'use_collision_border_{side}', False)
    gas.gravity = (0, 0, 0)
    gas.alpha = 0
    gas.beta = 0
    gas.vorticity = spec['vorticity']
    gas.burning_rate = spec['burning']
    gas.flame_smoke = spec['flame_smoke']
    gas.flame_vorticity = spec['flame_vorticity']
    gas.flame_max_temp = 3.0
    gas.use_noise = True
    gas.noise_scale = 2
    gas.noise_strength = spec['noise']
    gas.use_adaptive_domain = False
    bpy.context.view_layer.objects.active = domain
    domain.select_set(True)
    started = time.time()
    bpy.ops.fluid.bake_all()
    print(f'baked in {time.time() - started:.0f} s')


def read_grid(path, name, size):
    grid = openvdb.read(path, name)
    is_vector = 'vec3' in grid.valueTypeName
    data = np.zeros((size, size, size, 3) if is_vector else (size, size, size), np.float32)
    grid.copyToArray(data, ijk=(0, 0, 0))
    return data


def blend_frames(folder, sub, prefix, name, size, frame, last):
    low = int(math.floor(frame))
    share = frame - low
    data = read_grid(os.path.join(folder, sub, f'{prefix}_{low:04d}.vdb'), name, size)
    if share > 0.02 and low < last:
        after = read_grid(os.path.join(folder, sub, f'{prefix}_{low + 1:04d}.vdb'), name, size)
        data = data * (1 - share) + after * share
    return data


def resampler(cells, half_width, pixels):
    """Matrix that maps `cells` grid values to `pixels` samples of the cropped middle."""
    centre = cells / 2
    span = half_width * cells / 2
    edges = centre - span + (np.arange(pixels) + 0.5) * 2 * span / pixels
    reach = max(1.0, 2 * span / pixels)
    distance = np.abs(edges[:, None] - (np.arange(cells)[None] + 0.5)) / reach
    weights = np.clip(1 - distance, 0, None)
    # Outside of the domain there is nothing: only normalise by the full kernel.
    return (weights / reach).astype(np.float32)


def soften(volume, passes):
    for _ in range(passes):
        for axis in range(3):
            padded = np.pad(volume, [(1, 1) if a == axis else (0, 0) for a in range(3)], 'edge')
            take = lambda a, b: np.take(padded, np.arange(a, b), axis=axis)
            n = volume.shape[axis]
            volume = (take(0, n) + 2 * take(1, n + 1) + take(2, n + 2)) / 4
    return volume


def shrink(volume, factor):
    n = volume.shape[0] // factor
    return volume.reshape(n, factor, n, factor, n, factor).mean((1, 3, 5))


def grow(volume, factor):
    for axis in range(3):
        volume = np.repeat(volume, factor, axis)
    return volume


def render_frame(spec, folder, resolution, frame, frames_per_tile, half_width):
    """Looks along +Y (x right, z up) through the volume. Returns premultiplied images."""
    fine = resolution * 2
    last = spec['last']
    density = blend_frames(folder, 'noise', 'fluid_noise', 'density_noise', fine, frame, last)
    if spec['kind'] == 'BOTH':
        flame = blend_frames(folder, 'noise', 'fluid_noise', 'flame_noise', fine, frame, last)
        warmth = blend_frames(folder, 'data', 'fluid_data', 'temperature', resolution, frame, last)
        warmth = grow(soften(warmth, 1), 2)
    else:
        flame = np.zeros_like(density)
        warmth = flame
    velocity = blend_frames(folder, 'data', 'fluid_data', 'velocity', resolution, frame, last)

    # Fades towards the border of the domain, so nothing is ever cut off by a straight edge.
    line = np.abs((np.arange(fine) + 0.5) / fine * 2 - 1)
    radius = np.sqrt(line[:, None, None] ** 2 + line[None, :, None] ** 2 + line[None, None] ** 2)
    fade = np.clip((1.0 - radius) / 0.22, 0, 1).astype(np.float32)
    density *= fade
    flame *= fade

    step = DOMAIN / fine
    optical = density * step * spec['extinction']
    depth = np.cumsum(optical, axis=1)
    seen = np.exp(-(depth - optical))  # transmittance up to the front face of each cell
    cover = seen * (1 - np.exp(-optical))
    opacity = 1 - np.exp(-depth[:, -1])

    def lit(axis, backwards):
        """Light from one side, with a slow second term standing in for multiple scattering."""
        along = np.flip(optical, axis) if backwards else optical
        path = np.cumsum(along, axis=axis) - along * 0.5
        if backwards:
            path = np.flip(path, axis)
        light = 0.72 * np.exp(-path * spec['light']) + 0.28 * np.exp(-path * spec['light'] * 0.2)
        return (cover * light).sum(1)

    left, right = lit(0, False), lit(0, True)
    down, up = lit(2, False), lit(2, True)
    front, back = lit(1, False), lit(1, True)

    # Burning gas shines by itself; hot soot goes on glowing after the flame is gone.
    glow = np.clip(flame, 0, 1.2)
    soot = np.clip((warmth - 1.55) / 1.25, 0, 1) ** 1.5 * np.clip(density * 1.4, 0, 1) * 0.62 * fade
    hot = np.maximum(glow, soot)
    shine = 1 - np.exp(-hot * step * 34)
    heat = (seen * shine * hot).sum(1)
    # Fire lights the smoke around it.
    around = grow(soften(shrink(hot * hot, 4), 5), 4)
    heat += (cover * np.clip(around, 0, 1)).sum(1) * 0.34

    coarse_cover = shrink(cover, 2) * 8 + 1e-6
    weight = coarse_cover.sum(1)
    move_x = (coarse_cover * velocity[..., 0]).sum(1) / weight
    move_z = (coarse_cover * velocity[..., 2]).sum(1) / weight

    fine_map = resampler(fine, half_width, TILE)
    coarse_map = resampler(resolution, half_width, TILE // 2)
    big = lambda image: fine_map @ image @ fine_map.T
    # Share of the tile that the gas crosses until the next tile.
    to_tiles = frames_per_tile * CELLS_PER_VELOCITY / (half_width * resolution)
    opacity, heat = big(opacity), big(heat)
    sides = [big(image) for image in (left, right, down, up, front, back)]
    motion = [coarse_map @ (m * np.minimum(weight, 1)) @ coarse_map.T for m in (move_x, move_z)]
    cover_map = coarse_map @ np.minimum(weight, 1) @ coarse_map.T + 1e-4
    motion = [m / cover_map * to_tiles for m in motion]
    return heat, opacity, sides, motion


def fill_empty(image, opacity):
    """Spreads values into empty pixels, so filtering at the rim does not mix in zeros."""
    total, weight = image * opacity, opacity.copy()
    result = np.where(opacity > 0.02, image, 0)
    known = opacity > 0.02
    for _ in range(12):
        for axis in (0, 1):
            total = total + np.roll(total, 1, axis) + np.roll(total, -1, axis)
            weight = weight + np.roll(weight, 1, axis) + np.roll(weight, -1, axis)
        scale = max(weight.max(), 1e-9)
        total, weight = total / scale, weight / scale
        fresh = ~known & (weight > 1e-5)
        result[fresh] = total[fresh] / weight[fresh]
        known |= fresh
    return result


def place(sheet, index, tile):
    """Tiles come as [x, z]; sheets are rows from the top."""
    size = tile.shape[0]
    row, column = divmod(index, GRID)
    sheet[row * size:(row + 1) * size, column * size:(column + 1) * size] = tile.T[::-1]


def halve(image):
    return (image[::2, ::2] + image[1::2, ::2] + image[::2, 1::2] + image[1::2, 1::2]) / 4


def make_sheets(spec, folder, resolution):
    full = GRID * TILE
    big = {name: np.zeros((full, full), np.float32) for name in ('heat', 'alpha', 'mean', 'depth')}
    small = {
        name: np.zeros((full // 2, full // 2), np.float32)
        for name in ('side', 'height', 'motion_x', 'motion_y')
    }
    last = spec['last']
    for tile in range(FRAMES):
        frame = sim_frame(tile, last)
        ahead = sim_frame(min(tile + 1, FRAMES - 1), last) - sim_frame(min(tile, FRAMES - 2), last)
        heat, alpha, sides, motion = render_frame(
            spec, folder, resolution, frame, ahead, crop_at(tile / (FRAMES - 1)))
        cover = np.maximum(alpha, 1e-3)
        left, right, down, up, front, back = (side / cover for side in sides)
        mean = (left + right + down + up + front + back) / 6
        place(big['heat'], tile, heat)
        place(big['alpha'], tile, alpha)
        place(big['mean'], tile, fill_empty(mean, alpha))
        place(big['depth'], tile, fill_empty((front - back) / 2, alpha))
        place(small['side'], tile, halve(fill_empty((right - left) / 2, alpha)))
        place(small['height'], tile, halve(fill_empty((up - down) / 2, alpha)))
        place(small['motion_x'], tile, motion[0])
        place(small['motion_y'], tile, motion[1])
        print(f'tile {tile} frame {frame:.1f} heat {heat.max():.2f} cover {alpha.mean():.2f}'
              f' motion {max(np.abs(m).max() for m in motion):.3f}', flush=True)
    return big, small


def save(name, big, small, quality):
    full = GRID * TILE
    signed = lambda image, span: np.clip(image / span * 0.5 + 0.5, 0, 1)
    plane = np.zeros((full * 5, full), np.float32)
    plane[0:full] = big['heat']
    plane[full:full * 2] = big['alpha']
    plane[full * 2:full * 3] = big['mean']
    plane[full * 3:full * 4] = signed(big['depth'], 0.5)
    half = full // 2
    plane[full * 4:full * 4 + half, :half] = signed(small['side'], 0.5)
    plane[full * 4:full * 4 + half, half:] = signed(small['height'], 0.5)
    plane[full * 4 + half:, :half] = signed(small['motion_x'], MOTION_RANGE)
    plane[full * 4 + half:, half:] = signed(small['motion_y'], MOTION_RANGE)

    height, width = plane.shape
    pixels = np.ones((height, width, 4), np.float32)
    pixels[..., :3] = np.clip(plane, 0, 1)[::-1, :, None]
    image = bpy.data.images.new(name, width, height, alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(pixels.ravel())
    image.file_format = 'WEBP'
    path = os.path.join(OUT, f'{name}.webp')
    image.save(filepath=path, quality=quality)
    print(path, os.path.getsize(path) // 1024, 'KB')


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument('--only', default=','.join(EFFECTS))
    parser.add_argument('--res', type=int, default=128)
    parser.add_argument('--work', default=os.path.join(bpy.app.tempdir, 'vfx'))
    parser.add_argument('--quality', type=int, default=78)
    parser.add_argument('--reuse', action='store_true', help='keep the baked simulation')
    options = parser.parse_args(args)
    os.makedirs(OUT, exist_ok=True)
    options.work = os.path.abspath(options.work)
    os.makedirs(options.work, exist_ok=True)
    # Mantaflow leaves a file with its noise in the current folder.
    os.chdir(options.work)
    for name in options.only.split(','):
        spec = EFFECTS[name]
        folder = os.path.join(options.work, name)
        if not (options.reuse and os.path.isdir(folder)):
            shutil.rmtree(folder, ignore_errors=True)
            os.makedirs(folder)
            simulate(spec, options.res, folder)
        big, small = make_sheets(spec, folder, options.res)
        np.savez(os.path.join(options.work, f'{name}.npz'), **big, **small)
        save(name, big, small, options.quality)


main()
