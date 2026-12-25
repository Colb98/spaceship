"""Generates the texture set that every ship, boss and station shares.

Run with a Python that has numpy and Pillow (not Blender's own):

    python3 art/scripts/make_hull_textures.py [preview folder]

Everything tiles, except the decal sheet. Height fields are in metres, so normal maps keep
real slopes. Channels are listed in docs/models.md, "Texture set".
"""

import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "assets", "textures", "hull")
PREVIEW = sys.argv[1] if len(sys.argv) > 1 else None


# --- helpers --------------------------------------------------------------------------


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(n, rng, low, high, beta=1.0, aspect=(1.0, 1.0)):
    """Tileable noise in 0..1 with energy between `low` and `high` cycles per tile."""
    fy = np.fft.fftfreq(n)[:, None] * n * aspect[0]
    fx = np.fft.rfftfreq(n)[None, :] * n * aspect[1]
    f = np.sqrt(fx * fx + fy * fy)
    spectrum = np.fft.rfft2(rng.standard_normal((n, n)))
    gain = np.where((f >= low) & (f <= high), 1 / np.maximum(f, 1e-6) ** beta, 0)
    field = np.fft.irfft2(spectrum * gain, s=(n, n))
    lo, hi = np.percentile(field, [0.5, 99.5])
    return np.clip((field - lo) / (hi - lo), 0, 1)


def normal_xy(height, size_m, limit=1.6):
    """Slopes of a height field in metres, packed to 0..1. x is right, y is up (OpenGL)."""
    step = size_m / height.shape[0]
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * step)
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) / (2 * step)
    dx, dy = np.clip(dx, -limit, limit), np.clip(dy, -limit, limit)
    inv = 1 / np.sqrt(dx * dx + dy * dy + 1)
    return 0.5 - 0.5 * dx * inv, 0.5 - 0.5 * dy * inv


def save(name, channels, quality=None):
    data = np.stack([np.clip(c, 0, 1) for c in channels], -1)
    image = Image.fromarray((data * 255 + 0.5).astype(np.uint8))
    path = os.path.join(OUT, name + ".webp")
    if quality is None:
        image.save(path, lossless=True, quality=100, method=6)
    else:
        image.save(path, quality=quality, method=6)
    print(f"{name}.webp {image.size[0]}px {os.path.getsize(path) / 1024:.0f} KB")
    if PREVIEW:
        image.save(os.path.join(PREVIEW, name + ".png"))


def split(rect, rng, min_side, stop, out, bias=0.5):
    """Cuts a rectangle into panels. Long pieces are cut across, as on real airframes."""
    x0, y0, x1, y1 = rect
    w, h = x1 - x0, y1 - y0
    can_x, can_y = w >= 2 * min_side, h >= 2 * min_side
    if (not can_x and not can_y) or (w * h < stop and rng.random() < 0.55):
        out.append(rect)
        return
    along_x = can_x and (not can_y or rng.random() < bias * w / (bias * w + (1 - bias) * h))
    if along_x:
        cut = x0 + int(rng.integers(min_side, w - min_side + 1))
        split((x0, y0, cut, y1), rng, min_side, stop, out, bias)
        split((cut, y0, x1, y1), rng, min_side, stop, out, bias)
    else:
        cut = y0 + int(rng.integers(min_side, h - min_side + 1))
        split((x0, y0, x1, cut), rng, min_side, stop, out, bias)
        split((x0, cut, x1, y1), rng, min_side, stop, out, bias)


def border_distance(w, h, chamfers, signed=True):
    """Distance in pixels from the border of a w x h panel with cut corners.

    Signed, the cut-off corners are negative. Unsigned, they count as panels of their own.
    """
    y, x = np.mgrid[0:h, 0:w] + 0.5
    d = np.minimum(np.minimum(x, w - x), np.minimum(y, h - y))
    for corner, size in enumerate(chamfers):
        if size <= 0:
            continue
        cx = x if corner in (0, 3) else w - x
        cy = y if corner in (0, 1) else h - y
        cut = (cx + cy - size) / np.sqrt(2)
        d = np.minimum(d, cut if signed else np.abs(cut))
    return d


def disc(field, cx, cy, r, value, soft=1.0, mode="add"):
    n = field.shape[0]
    m = int(r + soft + 2)
    xs, ys = np.arange(int(cx) - m, int(cx) + m + 1), np.arange(int(cy) - m, int(cy) + m + 1)
    dist = np.hypot(xs[None, :] - cx, ys[:, None] - cy)
    shape = np.clip((r - dist) / soft + 0.5, 0, 1) * value
    grid = np.ix_(ys % n, xs % n)
    field[grid] = field[grid] + shape if mode == "add" else np.maximum(field[grid], shape)


# --- painted plating ------------------------------------------------------------------


def make_panels():
    n, size = 2048, 8.0  # 256 px per metre
    ppm = n / size
    rng = np.random.default_rng(41)
    height = np.zeros((n, n))
    tone = np.zeros((n, n))
    cavity = np.ones((n, n))
    rough = np.zeros((n, n))
    streak_source = np.zeros((n, n))

    unit = 16  # layout grid: 1/16 m
    rects = []
    split((0, 0, n // unit, n // unit), rng, 5, 260, rects, bias=0.42)
    for x0, y0, x1, y1 in rects:
        px0, py0, w, h = x0 * unit, y0 * unit, (x1 - x0) * unit, (y1 - y0) * unit
        chamfers = [0, 0, 0, 0]
        if rng.random() < 0.35:
            chamfers[int(rng.integers(4))] = unit * int(rng.integers(2, 5))
        d = border_distance(w, h, chamfers, signed=False) / ppm
        view = (slice(py0, py0 + h), slice(px0, px0 + w))
        wide = rng.random() < 0.3
        half = 0.007 if wide else 0.0045
        groove = 1 - smoothstep(half * 0.55, half * 1.5, d)
        height[view] -= groove * (0.0075 if wide else 0.005)
        cavity[view] = np.minimum(cavity[view], 1 - 0.7 * (1 - smoothstep(half * 0.8, half * 1.6, d)))
        streak_source[view] = np.maximum(streak_source[view], groove)
        level = rng.random()
        tone[view] = 0.5 + (level - 0.5) * (0.95 if rng.random() < 0.22 else 0.42)
        rough[view] = rng.random()
        # A few plates stand proud or sit low by some millimetres.
        height[view] += (rng.random() - 0.5) * 0.003

        kind = rng.random()
        wm, hm = w / ppm, h / ppm
        if kind < 0.42:  # fasteners around the edge
            pitch, inset = 0.085, 0.034
            for ax, length, other in (("x", wm, hm), ("y", hm, wm)):
                count = max(2, int((length - 2 * inset) / pitch))
                for i in range(count + 1):
                    t = inset + (length - 2 * inset) * i / count
                    for s in (inset, other - inset):
                        cx, cy = (t, s) if ax == "x" else (s, t)
                        fx, fy = px0 + cx * ppm, py0 + cy * ppm
                        disc(height, fx, fy, 2.6, -0.0016, 1.2)
                        disc(height, fx, fy, 1.4, 0.0014, 1.0)
        elif kind < 0.62 and min(wm, hm) > 0.45:  # inner hatch with screws
            m = 0.09
            hw, hh = w - int(2 * m * ppm), h - int(2 * m * ppm)
            hx, hy = px0 + int(m * ppm), py0 + int(m * ppm)
            di = border_distance(hw, hh, [14, 14, 14, 14]) / ppm
            hv = (slice(hy, hy + hh), slice(hx, hx + hw))
            line = (1 - smoothstep(0.003, 0.008, di)) * (di > 0)
            height[hv] -= line * 0.0045
            height[hv] += smoothstep(0.004, 0.012, di) * 0.0025
            cavity[hv] = np.minimum(cavity[hv], 1 - 0.7 * line)
            tone[hv] = np.where(di > 0, tone[hv] + (rng.random() - 0.5) * 0.22, tone[hv])
            for cx in (0.05, hw / ppm - 0.05):
                for cy in (0.05, hh / ppm - 0.05):
                    disc(height, hx + cx * ppm, hy + cy * ppm, 4.0, -0.0022, 1.2)
        elif kind < 0.72 and wm > 0.4 and hm > 0.3:  # louvres
            y, x = np.mgrid[0:h, 0:w] / ppm
            inside = (x > 0.09) & (x < wm - 0.09) & (y > 0.07) & (y < hm - 0.07)
            saw = ((x - 0.09) / 0.055) % 1.0
            height[view] += np.where(inside, (saw - 1) * 0.011, 0)
            cavity[view] = np.where(inside, np.minimum(cavity[view], 0.25 + 0.75 * saw), cavity[view])
            streak_source[view] = np.maximum(streak_source[view], inside * 0.7)
        elif kind < 0.8 and min(wm, hm) > 0.35:  # round filler cap
            r = min(0.13, min(wm, hm) * 0.28) * ppm
            cx, cy = px0 + w * 0.5, py0 + h * 0.5
            disc(height, cx, cy, r, -0.005, 1.6)
            disc(height, cx, cy, r - 3.2, 0.005, 1.6)
            disc(height, cx, cy, r * 0.42, -0.003, 1.6)

    grime = noise(n, rng, 2, 40, 1.1)
    # Streaks run aft (towards -u) from gaps and vents, as dirty air leaves them.
    streaks = np.zeros((n, n))
    seeds = streak_source * (noise(n, rng, 6, 300, 0.4) > 0.52)
    carry = seeds.copy()
    for _ in range(9):
        shift = 2 ** _
        carry = np.maximum(carry, np.roll(carry, -shift, 1) * (0.5 ** (shift / 95)))
    streaks = carry * smoothstep(0.35, 0.8, noise(n, rng, 3, 420, 0.7, aspect=(0.35, 6)))
    dirt = np.clip(0.62 * smoothstep(0.45, 0.95, grime) + 0.7 * streaks, 0, 1)

    nx, ny = normal_xy(height, size)
    save("hull_panels_normal", [nx, ny, cavity])
    save("hull_panels_mask", [tone, dirt, 0.6 * rough + 0.4 * noise(n, rng, 3, 60, 1.0)], 84)


# --- exposed machinery ----------------------------------------------------------------


def make_machinery():
    n, size = 1024, 2.56  # 400 px per metre
    ppm = n / size
    rng = np.random.default_rng(7)
    height = np.zeros((n, n))
    rects = []
    unit = 8
    split((0, 0, n // unit, n // unit), rng, 6, 220, rects)
    for x0, y0, x1, y1 in rects:
        px0, py0, w, h = x0 * unit, y0 * unit, (x1 - x0) * unit, (y1 - y0) * unit
        view = (slice(py0, py0 + h), slice(px0, px0 + w))
        y, x = np.mgrid[0:h, 0:w] / ppm
        wm, hm = w / ppm, h / ppm
        chamfers = [int(c) for c in rng.integers(0, 2, 4) * rng.integers(6, 18)]
        d = border_distance(w, h, chamfers) / ppm
        top = rng.uniform(0.008, 0.05)
        block = smoothstep(0.003, 0.010, d) * top
        kind = rng.random()
        if kind < 0.24:  # cooling fins
            along = x if wm > hm else y
            fin = np.abs(((along / 0.026) % 1) - 0.5) * 2
            block = np.where(d > 0.014, top * (0.35 + 0.65 * smoothstep(0.25, 0.6, fin)), block)
        elif kind < 0.46:  # bundle of pipes
            across, length = (y, hm) if wm > hm else (x, wm)
            count = max(2, int(length / 0.045))
            t = (across / length * count) % 1
            pipe = np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1)) * 0.022
            along = x if wm > hm else y
            clamp = np.abs(((along / 0.16) % 1) - 0.5) < 0.09
            block = np.where(d > 0.006, pipe + clamp * 0.007 * (pipe > 0.008), 0)
        elif kind < 0.6:  # nested cover plate
            block += smoothstep(0.03, 0.036, d) * 0.008 - smoothstep(0.055, 0.06, d) * 0.012
        elif kind < 0.72:  # round housings
            block *= 0.5
            r = min(wm, hm) * 0.34
            count = max(1, int(max(wm, hm) / (r * 2.6)))
            for i in range(count):
                t = (i + 0.5) / count
                cx, cy = (t * wm, hm / 2) if wm > hm else (wm / 2, t * hm)
                rr = np.hypot(x - cx, y - cy)
                block += smoothstep(r, r - 0.006, rr) * 0.02 - smoothstep(r * 0.55, r * 0.5, rr) * 0.024
        height[view] = block
        for _ in range(int(rng.integers(0, 5))):
            disc(height, px0 + rng.uniform(0.15, 0.85) * w, py0 + rng.uniform(0.15, 0.85) * h, 3.2, 0.005, 1.4)
    # Hoses that cross the blocks.
    for _ in range(2):
        base = rng.uniform(0, n)
        wave = noise(n, rng, 1, 3, 1.5)[0] * 70
        rows = np.arange(n)
        for offset in range(-9, 10):
            radius = 0.022 * np.sqrt(max(0.0, 1 - (offset / 9.5) ** 2))
            idx = (base + wave + offset).astype(int) % n
            height[idx, rows] = np.maximum(height[idx, rows], 0.034 + radius)
    nx, ny = normal_xy(height, size, 2.2)
    blurred = height.copy()
    ao = np.ones((n, n))
    for shift in (2, 4, 8, 16):
        for sy, sx in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            other = np.roll(height, (sy * shift, sx * shift), (0, 1))
            ao -= np.clip((other - blurred) / (shift / ppm), 0, 1.2) * 0.045
    save("hull_machinery_normal", [nx, ny, np.clip(ao, 0, 1) ** 1.3])


# --- alien shell ----------------------------------------------------------------------


def worley(n, points, stretch):
    """Two nearest distances and the owner on a torus, by brute force over the points."""
    y, x = np.mgrid[0:n, 0:n] / n
    f1 = np.full((n, n), 9.0)
    f2 = np.full((n, n), 9.0)
    owner = np.zeros((n, n), int)
    for i, (px, py) in enumerate(points):
        dx = np.abs(x - px)
        dy = np.abs(y - py)
        dx, dy = np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy)
        d = np.sqrt((dx * stretch[0]) ** 2 + (dy * stretch[1]) ** 2)
        closer = d < f1
        f2 = np.where(closer, f1, np.minimum(f2, d))
        owner = np.where(closer, i, owner)
        f1 = np.where(closer, d, f1)
    return f1, f2, owner


def warp(field, dx, dy):
    n = field.shape[0]
    y, x = np.mgrid[0:n, 0:n]
    return field[(y + dy).astype(int) % n, (x + dx).astype(int) % n]


def make_alien():
    n, size = 1024, 4.0
    rng = np.random.default_rng(19)
    bend_x = (noise(n, rng, 1, 7, 1.6) - 0.5) * 170
    bend_y = (noise(n, rng, 1, 7, 1.6) - 0.5) * 170
    # Large plates stretched along the body, each split into finer ribs.
    f1, f2, owner = worley(n, rng.random((46, 2)), (0.55, 1.5))
    seam = f2 - f1
    level = rng.random(46)[owner]
    dome = np.clip(1 - f1 / 0.13, 0, 1)
    height = 0.055 * smoothstep(0.0, 0.035, seam) + 0.05 * dome**0.7 + 0.012 * level
    ribs = 0.5 + 0.5 * np.sin((f1 * 260) + level * 9)
    height += 0.0045 * ribs * smoothstep(0.02, 0.06, seam)
    height, seam_w, level_w = (warp(f, bend_x, bend_y) for f in (height, seam, level))
    s1, s2, _ = worley(n, rng.random((420, 2)), (0.8, 1.2))
    pores = warp(s2 - s1, bend_x * 0.5, bend_y * 0.5)
    height -= 0.010 * (1 - smoothstep(0.0, 0.012, pores)) * smoothstep(0.35, 0.7, level_w)
    height += 0.004 * noise(n, rng, 10, 140, 1.0)
    nx, ny = normal_xy(height, size, 1.4)
    cavity = 0.12 + 0.88 * smoothstep(0.0, 0.030, seam_w)
    save("hull_alien_normal", [nx, ny, cavity])


# --- fine detail ----------------------------------------------------------------------


def make_detail():
    n = 1024
    rng = np.random.default_rng(3)
    scale = 2
    image = Image.new("L", (n * scale, n * scale), 0)
    draw = ImageDraw.Draw(image)
    for _ in range(900):
        x, y = rng.uniform(0, n * scale, 2)
        angle = rng.normal(0, 0.55) if rng.random() < 0.6 else rng.uniform(0, np.pi)
        length = rng.exponential(60) + 12
        bend = rng.normal(0, 0.12)
        value = int(rng.uniform(60, 255))
        points = [(x, y)]
        for _step in range(6):
            points.append(
                (points[-1][0] + np.cos(angle) * length / 3, points[-1][1] + np.sin(angle) * length / 3)
            )
            angle += bend
        for ox in (-n * scale, 0, n * scale):
            for oy in (-n * scale, 0, n * scale):
                draw.line([(px + ox, py + oy) for px, py in points], fill=value, width=1 if rng.random() < 0.8 else 2)
    scratches = np.asarray(image.resize((n, n), Image.LANCZOS)) / 255.0
    scratches = np.clip(scratches * 1.6, 0, 1)
    brushed = 0.65 * noise(n, rng, 4, 500, 0.35, aspect=(1, 14)) + 0.35 * noise(n, rng, 60, 500, 0.2)
    blotch = noise(n, rng, 2, 256, 1.05)
    save("hull_detail", [scratches, brushed, blotch], 88)


# --- decals ---------------------------------------------------------------------------


def make_decals():
    """Sheet of 4 x 8 cells of 256 x 128 px. The cells are listed in docs/models.md."""
    s = 2
    cw, ch = 256 * s, 128 * s
    image = Image.new("L", (1024 * s, 1024 * s), 0)
    draw = ImageDraw.Draw(image)

    def font(px):
        return ImageFont.load_default(px * s)

    def cell(c, r):
        return c * cw, r * ch

    def text(c, r, value, px, stroke=0, dy=0, spacing=0):
        x, y = cell(c, r)
        f = font(px)
        width = sum(draw.textlength(ch_, font=f) + spacing * s for ch_ in value) - spacing * s
        cx = x + (cw - width) / 2
        for ch_ in value:
            draw.text((cx, y + ch / 2 + dy * s), ch_, font=f, fill=255, anchor="lm", stroke_width=stroke * s)
            cx += draw.textlength(ch_, font=f) + spacing * s

    def bridge(c, r, xs, width=5):
        """Stencil bridges: thin gaps through the letters."""
        x, y = cell(c, r)
        for bx in xs:
            draw.rectangle([x + bx * s, y, x + (bx + width) * s, y + ch], fill=0)

    text(0, 0, "07", 118, 7, spacing=16)
    bridge(0, 0, (84,), 5)
    text(1, 0, "SPX-07", 48, 3, dy=-14, spacing=3)
    text(1, 0, "ORBITAL DEFENCE WING", 15, 0, dy=26, spacing=1)
    text(2, 0, "DANGER", 40, 3, dy=-16, spacing=3)
    text(2, 0, "JET INTAKE  KEEP CLEAR 4M", 14, 0, dy=20, spacing=1)
    text(3, 0, "NO STEP", 42, 2, spacing=3)

    # Hazard stripes: the left and right edges match, so strips can repeat the cell.
    x, y = cell(0, 1)
    for i in range(-3, 9):
        a = x + i * cw / 4
        shape = [(a, y + ch * 0.98), (a + cw / 8, y + ch * 0.98), (a + cw / 8 + ch, y + 2), (a + ch, y + 2)]
        draw.polygon(shape, fill=255)
    draw.rectangle([x + cw, y, x + cw * 3, y + ch], fill=0)
    # Chevrons
    x, y = cell(1, 1)
    for i in range(3):
        a = x + (30 + i * 66) * s
        t, w = 30 * s, 58 * s
        draw.polygon(
            [(a, y + 10 * s), (a + t, y + 10 * s), (a + t + w, y + ch / 2), (a + t, y + ch - 10 * s),
             (a, y + ch - 10 * s), (a + w, y + ch / 2)], fill=255)
    # Squadron emblem: a ring, a swept wing and a star
    x, y = cell(2, 1)
    cx, cy = x + cw / 2, y + ch / 2
    r = ch * 0.46
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    draw.ellipse([cx - r * 0.86, cy - r * 0.86, cx + r * 0.86, cy + r * 0.86], fill=0)
    draw.polygon([(cx - r * 0.72, cy + r * 0.3), (cx, cy - r * 0.62), (cx + r * 0.72, cy + r * 0.3),
                  (cx, cy - r * 0.12)], fill=255)
    draw.polygon([(cx - r * 0.3, cy + r * 0.46), (cx, cy + r * 0.1), (cx + r * 0.3, cy + r * 0.46),
                  (cx, cy + r * 0.66)], fill=255)
    # Arrow with a caption
    x, y = cell(3, 1)
    draw.polygon([(x + 14 * s, y + ch / 2), (x + 74 * s, y + 24 * s), (x + 74 * s, y + 50 * s),
                  (x + 128 * s, y + 50 * s), (x + 128 * s, y + 78 * s), (x + 74 * s, y + 78 * s),
                  (x + 74 * s, y + 104 * s)], fill=255)
    f = font(28)
    draw.text((x + 140 * s, y + ch / 2 - 18 * s), "RESCUE", font=f, fill=255, anchor="lm", stroke_width=s)
    draw.text((x + 140 * s, y + ch / 2 + 16 * s), "PULL 2X", font=font(19), fill=255, anchor="lm")

    # Dense service captions: unreadable at a distance, believable up close
    rng = np.random.default_rng(5)
    words = "FUEL OXID LOCK 28V DC BUS A VENT PRESS 210 BAR CHECK SEAL TORQUE 45 NM HATCH REL SYS 3 GROUND".split()
    for c in range(4):
        x, y = cell(c, 2)
        draw.rectangle([x + 12 * s, y + 12 * s, x + 244 * s, y + 116 * s], outline=255, width=2 * s)
        for row in range(4):
            line = " ".join(words[int(i)] for i in rng.integers(0, len(words), 4))
            draw.text((x + 22 * s, y + (28 + row * 22) * s), line[: 26 - 2 * c], font=font(14), fill=255, anchor="lm")
        if c % 2:
            draw.rectangle([x + 190 * s, y + 70 * s, x + 236 * s, y + 108 * s], fill=255)
    # Solid bars, brackets, dashed line, dots
    x, y = cell(0, 3)
    draw.rectangle([x + 2, y + 2, x + cw - 3, y + ch - 3], fill=255)
    x, y = cell(1, 3)
    for i in range(8):
        draw.rectangle([x + (i * 32 + 4) * s, y + 52 * s, x + (i * 32 + 24) * s, y + 76 * s], fill=255)
    x, y = cell(2, 3)
    for sx in (0, 1):
        for sy in (0, 1):
            px = x + (12 * s if sx == 0 else cw - 12 * s)
            py = y + (10 * s if sy == 0 else ch - 10 * s)
            dx, dy = (1 if sx == 0 else -1), (1 if sy == 0 else -1)
            for w_, h_ in ((60, 9), (9, 40)):
                draw.rectangle([min(px, px + dx * w_ * s), min(py, py + dy * h_ * s),
                                max(px, px + dx * w_ * s), max(py, py + dy * h_ * s)], fill=255)
    x, y = cell(3, 3)
    for i in range(6):
        for j in range(3):
            cx_, cy_ = x + (26 + i * 41) * s, y + (24 + j * 40) * s
            draw.ellipse([cx_ - 9 * s, cy_ - 9 * s, cx_ + 9 * s, cy_ + 9 * s], fill=255)
    # Station signs, larger letters
    text(0, 4, "DOCK", 66, 5, spacing=6)
    text(1, 4, "FUEL", 66, 5, spacing=6)
    text(2, 4, "REPAIR", 56, 4, spacing=4)
    text(3, 4, "BAY", 66, 5, spacing=6)
    for i in range(8):
        text(i % 4, 5 + i // 4, f"{i + 1:02d}", 112, 7, spacing=14)
        bridge(i % 4, 5 + i // 4, (84,) if i + 1 in (1, 7) else (84, 166), 5)
    sheet = np.asarray(image.resize((1024, 1024), Image.LANCZOS)) / 255.0
    save("hull_decals", [sheet, sheet, sheet])


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
    make_panels()
    make_machinery()
    make_alien()
    make_detail()
    make_decals()
