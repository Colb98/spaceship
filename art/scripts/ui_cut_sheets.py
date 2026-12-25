"""Cuts the ARIA sheets into the files of assets/ui."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

src = Path(sys.argv[1]); prev = Path(sys.argv[2]); out = Path(sys.argv[3])
for d in ('glyphs', 'items', 'systems', 'portraits', 'art'):
    (out / d).mkdir(parents=True, exist_ok=True)

from scipy import ndimage

def own_mask(alpha, cols, rows, grow):
    """Which cell each pixel belongs to: a shape stays whole when it leans into the next cell."""
    solid = ndimage.binary_dilation(alpha > 0.12, iterations=grow)
    labels, count = ndimage.label(solid)
    h, w = alpha.shape
    owner = np.full(count+1, -1)
    for i, (cy, cx) in enumerate(ndimage.center_of_mass(np.ones_like(alpha), labels, range(1, count+1)), 1):
        owner[i] = min(rows-1, int(cy/h*rows))*cols + min(cols-1, int(cx/w*cols))
    return owner[labels]

def whole(img, cols, rows, grow, alpha):
    """The pictures of a sheet, each on the full sheet with everything else cleared."""
    owner = own_mask(alpha, cols, rows, grow)
    for i in range(cols*rows):
        a = np.asarray(img).copy()
        a[..., 3] = np.where(owner == i, a[..., 3], 0)
        yield Image.fromarray(a)

def cells(img, cols, rows):
    w, h = img.width / cols, img.height / rows
    for r in range(rows):
        for c in range(cols):
            yield img.crop((round(c*w), round(r*h), round((c+1)*w), round((r+1)*h)))

def fit(img, box, size, content):
    img = img.crop(box)
    k = content / max(img.size)
    img = img.resize((max(1, round(img.width*k)), max(1, round(img.height*k))), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size), (255, 255, 255, 0))
    canvas.paste(img, ((size-img.width)//2, (size-img.height)//2))
    return canvas

def biggest_box(alpha, pad=2):
    ys, xs = np.where(alpha > 0.35)
    return (max(0, xs.min()-pad), max(0, ys.min()-pad), min(alpha.shape[1], xs.max()+1+pad), min(alpha.shape[0], ys.max()+1+pad))

GLYPHS = {
 'glyphs1.png': ['pulse_cannon','gatling_rail','plasma_scatter','beam_laser','rift_lance','homing_missile','cluster_rocket','gravity_mine','heavy_torpedo','standard','thermal','piercing','arc','ion','emp','shield_burst'],
 'glyphs2.png': ['decoy','escort_drone','overdrive','engine','wings','hull','cockpit','reactor','scrap','core','fuel','repair_kit','key_shard','star','paint','neon'],
 'glyphs3.png': ['patrol','chase','defend','assault','escort','scan','rescue','hunt','sabotage','outrun','salvage','tunnel','boss','mines','gate','dock'],
}
for file, names in GLYPHS.items():
    sheet = Image.open(src/file).convert('RGBA')
    for name, cell in zip(names, whole(sheet, 4, 4, 5, np.asarray(sheet)[..., 3]/255.0)):
        a = np.asarray(cell).astype(float)/255
        alpha = a[..., 3] * a[..., :3].mean(-1)
        alpha = np.clip((alpha-0.18)/0.64, 0, 1)
        img = np.dstack([np.full(alpha.shape+(3,), 255.0), alpha*255]).astype(np.uint8)
        fit(Image.fromarray(img), biggest_box(alpha), 128, 120).save(out/'glyphs'/f'{name}.webp', quality=70, alpha_quality=85, method=6)

ITEMS = {
 'weapons.png': ['pulse_cannon','gatling_rail','plasma_scatter','beam_laser','rift_lance','homing_missile','cluster_rocket','gravity_mine','heavy_torpedo'],
 'ammo.png': ['standard','thermal','piercing','arc','ion','emp','shield_burst','decoy','escort_drone'],
 'parts.png': ['engine','wings','hull','cockpit','reactor','overdrive','scrap','core','repair_kit'],
}
for file, names in ITEMS.items():
    sheet = Image.open(src/file).convert('RGBA')
    for name, cell in zip(names, whole(sheet, 3, 3, 1, np.asarray(sheet)[..., 3]/255.0)):
        a = np.asarray(cell).astype(float)
        alpha = np.clip((a[..., 3]/255-0.06)/0.9, 0, 1)
        a[..., 3] = alpha*255
        fit(Image.fromarray(a.astype(np.uint8)), biggest_box(alpha), 288, 280).save(out/'items'/f'{name}.webp', quality=84, alpha_quality=90, method=6)

# Bodies whose dark side must hide the stars behind them: centre and radius, parts of the picture.
DISCS = {
 'helios_reach': (0.64, 0.636, 0.222), 'ember_forge': (0.712, 0.644, 0.267), 'tempest_crown': (0.504, 0.492, 0.472),
 'unknown': (0.492, 0.48, 0.47), 'null_crown': (0.508, 0.49, 0.115), 'verdant_maw': (0.5, 0.42, 0.21),
}
GAIN = {'unknown': 4.5, 'citadel_line': 7, 'iron_graveyard': 6}
SYSTEMS = {
 'systems1.png': ['helios_reach','cryo_veil','ember_forge','verdant_maw','prism_expanse','iron_graveyard'],
 'systems2.png': ['tempest_crown','binary_rift','citadel_line','null_crown','unknown','endless'],
}
for file, names in SYSTEMS.items():
    sheet = np.asarray(Image.open(src/file).convert('RGB')).astype(float)/255
    sheet = np.clip((sheet-0.012)/0.988, 0, 1)
    light = sheet.max(-1)
    owner = own_mask(ndimage.gaussian_filter(light, 3)*4, 3, 2, 6)
    for i, name in enumerate(names):
        alpha = np.clip(light*GAIN.get(name, 2.6), 0, 1)*ndimage.gaussian_filter((owner == i).astype(float), 4)
        x0, y0, x1, y1 = biggest_box(np.where(owner == i, np.clip(light*2.6, 0, 1), 0)*2.5, 6)
        size = max(x1-x0, y1-y0); cx, cy = (x0+x1)/2, (y0+y1)/2
        box = [round(cx-size/2), round(cy-size/2), round(cx+size/2), round(cy+size/2)]
        cut = lambda a: np.asarray(Image.fromarray((np.clip(a, 0, 1)*255).astype(np.uint8)).crop(box).resize((512, 512), Image.LANCZOS)).astype(float)/255
        rgb, a = cut(sheet), cut(alpha)
        if name in DISCS:
            dx, dy, r = DISCS[name]
            yy, xx = np.mgrid[0:512, 0:512]/512
            a = np.maximum(a, np.clip((r-np.hypot(xx-dx, yy-dy))*170, 0, 1))
        rgb = np.where(a[..., None] > 0.004, rgb/np.maximum(a, 0.004)[..., None], 0)
        Image.fromarray((np.dstack([np.clip(rgb, 0, 1), a])*255).astype(np.uint8)).save(out/'systems'/f'{name}.webp', quality=84, alpha_quality=88, method=6)

portraits = {'commander': src/'commander.png'}
for name, f in (p.split('=') for p in sys.argv[4:]):
    portraits[name] = prev/f
for name, f in portraits.items():
    Image.open(f).convert('RGB').resize((400, 400), Image.LANCZOS).save(out/'portraits'/f'{name}.webp', quality=84, method=6)

logo = Image.open(src/'logo.png').convert('RGBA')
a = np.asarray(logo).astype(float); al = np.clip((a[..., 3]/255-0.1)/0.86, 0, 1); a[..., 3] = al*255
logo = Image.fromarray(a.astype(np.uint8)).crop(biggest_box(al, 4))
logo.save(out/'art'/'logo.webp', quality=92, alpha_quality=95, method=6)
print('logo', logo.size)

key = Image.open(src/'keyart.jpg').convert('RGB'); h = round(key.width*9/16); t = 0
key.resize((2560, round(2560*key.height/key.width)), Image.LANCZOS).save(out/'art'/'title.webp', quality=92, method=6)
gal = Image.open(src/'galaxy.jpg').convert('RGB')
gal.resize((2304, round(2304*gal.height/gal.width)), Image.LANCZOS).save(out/'art'/'galaxy.webp', quality=86, method=6)

cr = np.asarray(Image.open(src/'cracks.png').convert('RGB').resize((1920, 1080), Image.LANCZOS)).astype(float)/255
m = np.clip((cr.max(-1)-0.05)/0.8, 0, 1)
rgb = np.clip(cr/np.maximum(cr.max(-1, keepdims=True), 0.02), 0, 1)
Image.fromarray((np.dstack([rgb, m**0.85])*255).astype(np.uint8)).save(out/'art'/'cracks.webp', quality=60, alpha_quality=70, method=6)
total = 0
for f in sorted(out.rglob('*.webp')): total += f.stat().st_size
print('total KB', total//1024)
