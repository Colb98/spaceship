// Letters as textures: a sharp coverage picture, and a distance field (how far inside or outside
// the outline a point is) from which the shaders make bevels, edge light, glow and soft focus.
import { createTexture } from './gl.mjs';

const FAR = 1e20;

/** Squared distance transform of one row or column (Felzenszwalb and Huttenlocher). */
function transformLine(grid, offset, stride, length, f, v, z) {
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  f[0] = grid[offset];
  for (let q = 1, k = 0; q < length; q++) {
    f[q] = grid[offset + q * stride];
    let s;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  for (let q = 0, k = 0; q < length; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    grid[offset + q * stride] = f[r] + (q - r) * (q - r);
  }
}

function transform(grid, width, height) {
  const size = Math.max(width, height);
  const f = new Float64Array(size);
  const z = new Float64Array(size + 1);
  const v = new Uint32Array(size);
  for (let x = 0; x < width; x++) transformLine(grid, x, width, height, f, v, z);
  for (let y = 0; y < height; y++) transformLine(grid, y * width, 1, width, f, v, z);
}

/** Signed distance in pixels, positive inside, of the red channel of a canvas picture. */
export function distanceField(image) {
  const { width, height, data } = image;
  const outer = new Float64Array(width * height);
  const inner = new Float64Array(width * height);
  for (let i = 0; i < outer.length; i++) {
    const a = data[i * 4] / 255;
    const d = 0.5 - a;
    outer[i] = a >= 1 ? 0 : a <= 0 ? FAR : Math.max(0, d) ** 2;
    inner[i] = a >= 1 ? FAR : a <= 0 ? 0 : Math.max(0, -d) ** 2;
  }
  transform(outer, width, height);
  transform(inner, width, height);
  const field = new Float32Array(outer.length);
  for (let i = 0; i < field.length; i++) field[i] = Math.sqrt(inner[i]) - Math.sqrt(outer[i]);
  // The steps of the pixel grid would show as teeth in the bevels of curved edges.
  for (let pass = 0; pass < 3; pass++) smoothField(field, width, height);
  return field;
}

/** One pass of a small Gauss filter in both directions. */
function smoothField(field, width, height) {
  const line = new Float32Array(Math.max(width, height));
  const run = (start, stride, length) => {
    for (let i = 0; i < length; i++) line[i] = field[start + i * stride];
    for (let i = 2; i < length - 2; i++)
      field[start + i * stride] =
        (line[i - 2] + line[i + 2] + 4 * (line[i - 1] + line[i + 1]) + 6 * line[i]) / 16;
  };
  for (let y = 0; y < height; y++) run(y * width, 1, width);
  for (let x = 0; x < width; x++) run(x, width, height);
}

const surface = (width, height) => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#fff';
  return { canvas, context };
};

const STRETCH = {
  50: 'ultra-condensed',
  62.5: 'extra-condensed',
  75: 'condensed',
  87.5: 'semi-condensed',
  100: 'normal',
  112.5: 'semi-expanded',
  125: 'expanded',
};

function setFont(context, { weight, stretch }, size) {
  context.font = `${weight} ${size}px Saira`;
  context.fontStretch = STRETCH[stretch];
  context.fontKerning = 'normal';
  context.textBaseline = 'alphabetic';
}

/**
 * Letters of one style. All measures of the result are in cap heights, so a line is laid out once
 * and drawn at any size; `cap` is the largest cap height in pixels it will be drawn at.
 */
export function createGlyphs(gl, text, style, cap, { pad = 0.5, fieldCap = 320 } = {}) {
  const probe = surface(8, 8).context;
  setFont(probe, style, 1000);
  const em = 1000 / probe.measureText('H').actualBoundingBoxAscent;
  const chars = [...new Set(text.replace(/\s/g, ''))];
  const widthOf = (string) => (probe.measureText(string).width / 1000) * em;
  const cells = new Map();
  let right = 0;
  for (const char of chars) {
    const width = widthOf(char) + pad * 2;
    cells.set(char, { x: right, width });
    right += width;
  }
  const tall = 1 + pad * 2;
  const draw = (scale) => {
    const { canvas, context } = surface(Math.ceil(right * scale), Math.ceil(tall * scale));
    setFont(context, style, em * scale);
    for (const [char, cell] of cells)
      context.fillText(char, (cell.x + pad) * scale, (pad + 1) * scale);
    return { canvas, context };
  };

  const scale = Math.min(cap, 16000 / right);
  const cover = createTexture(gl, { min: gl.LINEAR_MIPMAP_LINEAR });
  const sharp = draw(scale).canvas;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, sharp);
  gl.generateMipmap(gl.TEXTURE_2D);

  const coarse = Math.min(fieldCap, scale);
  const { canvas, context } = draw(coarse);
  const pixels = distanceField(context.getImageData(0, 0, canvas.width, canvas.height));
  for (let i = 0; i < pixels.length; i++) pixels[i] /= coarse;
  const field = createTexture(gl);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.R16F,
    canvas.width,
    canvas.height,
    0,
    gl.RED,
    gl.FLOAT,
    pixels,
  );
  // Rounding the canvas up makes it a little larger than the cells: account for it.
  const wide = [sharp.width / scale, sharp.height / scale];
  const wideField = [canvas.width / coarse, canvas.height / coarse];
  return { cover, field, cells, pad, tall, wide, wideField, texel: 1 / coarse, widthOf };
}

/** Places the letters of a line: x of each cell in cap heights, with the line starting at 0. */
export function layOut(glyphs, text, tracking) {
  const letters = [];
  let x = 0;
  const chars = [...text];
  for (const [index, char] of chars.entries()) {
    const next = chars[index + 1];
    const advance = next
      ? glyphs.widthOf(char + next) - glyphs.widthOf(next)
      : glyphs.widthOf(char);
    if (char.trim()) letters.push({ char, x, slot: index, cell: glyphs.cells.get(char) });
    x += advance + (next ? tracking : 0);
  }
  return { letters, width: x, slots: chars.length };
}
