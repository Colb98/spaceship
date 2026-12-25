// The logo of the game (assets/ui/art/logo.webp) rebuilt from its letter shapes, so that it stays
// sharp at any size and its bevels can be lit. Coordinates are the pixels of that picture.
import { createTexture } from './gl.mjs';
import { distanceField } from './type.mjs';

export const LOGO_WIDTH = 1494;
export const LOGO_HEIGHT = 164;
export const LOGO_PAD = 70;
/** The light in the middle of the A: x, top, bottom, half width. */
export const LOGO_BLADE = [442.2, 48, 113, 1.7];

const TOP = 19.75;
const LOW = 157;
const UPPER = 53.6;
const LOWER = 123.4;

/** Draws a closed outline; the third number of a point rounds its corner. */
function outline(path, points) {
  const n = points.length;
  const [ax, ay] = points[n - 1];
  const [bx, by] = points[0];
  path.moveTo((ax + bx) / 2, (ay + by) / 2);
  for (let i = 0; i < n; i++) {
    const [x, y, r = 0] = points[i];
    const [nx, ny] = points[(i + 1) % n];
    path.arcTo(x, y, nx, ny, r);
  }
  path.closePath();
}

const box = (path, x0, y0, x1, y1, r = 2.2) =>
  outline(path, [
    [x0, y0, r],
    [x1, y0, r],
    [x1, y1, r],
    [x0, y1, r],
  ]);

function letterS(path, left, right) {
  outline(path, [
    [left - 7.6, LOW, 2.4],
    [left + 15.6, LOWER, 2],
    [right - 43.7, LOWER, 8.8],
    [right - 43.7, 105.7, 8.8],
    [left, 105.7, 42.9],
    [left, TOP, 42.9],
    [right + 3.4, TOP, 2.6],
    [right - 17.6, UPPER, 2],
    [left + 41.6, UPPER, 9.1],
    [left + 41.6, 71.9, 9.1],
    [right, 71.9, 42.5],
    [right, LOW, 42.5],
  ]);
}

function letterP(path, left, right) {
  outline(path, [
    [left, TOP, 2.2],
    [right, TOP, 43.7],
    [right, 107.4, 43.7],
    [left + 40, 107.4, 0.6],
    [left + 40, LOW, 2.2],
    [left, LOW, 2.2],
  ]);
  // The counter runs the other way round and stays open.
  outline(path, [
    [left + 40, 76, 0.4],
    [right - 42, 76, 11],
    [right - 42, UPPER, 11],
    [left + 40, UPPER, 0.4],
  ]);
}

/** Everything but the A. */
function letters() {
  const path = new Path2D();
  letterS(path, 8.4, 190);
  letterP(path, 204.1, 369.4);
  outline(path, [
    [537.2, TOP, 43],
    [702, TOP, 2.2],
    [702, UPPER, 2.2],
    [579, UPPER, 17],
    [579, LOWER, 17],
    [702, LOWER, 2.2],
    [702, LOW, 2.2],
    [537.2, LOW, 43],
  ]);
  outline(path, [
    [717.1, TOP, 2.2],
    [880.4, TOP, 2.2],
    [880.4, UPPER, 2.2],
    [758.9, UPPER, 0.6],
    [758.9, 71.4, 0.6],
    [869.2, 71.4, 2.2],
    [869.2, 105.2, 2.2],
    [758.9, 105.2, 0.6],
    [758.9, LOWER - 0.3, 0.6],
    [880.4, LOWER - 0.3, 2.2],
    [880.4, LOW, 2.2],
    [717.1, LOW, 2.2],
  ]);
  letterS(path, 893.8, 1073.1);
  outline(path, [
    [1087, TOP, 2.2],
    [1127.5, TOP, 2.2],
    [1127.5, 71.4, 0.6],
    [1213.2, 71.4, 0.6],
    [1213.2, TOP, 2.2],
    [1254.5, TOP, 2.2],
    [1254.5, LOW, 2.2],
    [1213.2, LOW, 2.2],
    [1213.2, 105.4, 0.6],
    [1127.5, 105.4, 0.6],
    [1127.5, LOW, 2.2],
    [1087, LOW, 2.2],
  ]);
  box(path, 1271.6, TOP, 1312.2, LOW);
  letterP(path, 1329.2, 1489.6);
  return path;
}

/** The A: a ship seen from above, its wings reaching under the neighbours. */
function ship() {
  const path = new Path2D();
  const axis = 442.2;
  const side = (m) => {
    const x = (value) => axis + m * (axis - value);
    return { x };
  };
  const l = side(-1);
  const r = side(1);
  path.moveTo(axis, 4);
  path.quadraticCurveTo(r.x(409.6), 59, r.x(368.5), 111);
  path.quadraticCurveTo(r.x(361.5), 119.8, r.x(350), 124.2);
  path.lineTo(r.x(243.4), 160.3);
  path.lineTo(r.x(400.6), 146.8);
  path.lineTo(axis, 38);
  path.lineTo(l.x(400.6), 146.8);
  path.lineTo(l.x(243.4), 160.3);
  path.lineTo(l.x(350), 124.2);
  path.quadraticCurveTo(l.x(361.5), 119.8, l.x(368.5), 111);
  path.quadraticCurveTo(l.x(409.6), 59, axis, 4);
  path.closePath();
  return path;
}

/** The fine cut through the stems: from, to; the ends lean as in the original. */
const CUTS = [
  [0, 58.8],
  [200, 241.8],
  [532, 578.2],
  [712, 756.4],
  [888, 944.4],
  [1082, 1125.2],
  [1216, 1260],
  [1266, 1318],
  [1324, 1367.4],
];

/**
 * One texture: distance to the edges in logo pixels (cuts and the gap at the wing count as
 * edges), coverage of the whole logo, and coverage without cuts and gap.
 */
export function createLogo(gl, width) {
  const scale = Math.min(3, Math.max(0.5, width / LOGO_WIDTH));
  const w = Math.ceil((LOGO_WIDTH + LOGO_PAD * 2) * scale);
  const h = Math.ceil((LOGO_HEIGHT + LOGO_PAD * 2) * scale);
  const draw = (paint) => {
    const canvas = new OffscreenCanvas(w, h);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = '#000';
    context.fillRect(0, 0, w, h);
    context.setTransform(scale, 0, 0, scale, LOGO_PAD * scale, LOGO_PAD * scale);
    context.fillStyle = '#fff';
    paint(context);
    return context.getImageData(0, 0, w, h);
  };
  const body = letters();
  const wing = ship();
  const whole = draw((context) => {
    context.fill(body);
    context.fill(wing);
  });
  const cut = draw((context) => {
    context.fill(body);
    context.fillStyle = '#000';
    context.strokeStyle = '#000';
    for (const [from, to] of CUTS) {
      context.beginPath();
      context.moveTo(from, 80.6);
      context.lineTo(to + 0.6, 80.6);
      context.lineTo(to - 0.6, 84);
      context.lineTo(from, 84);
      context.fill();
    }
    context.lineWidth = 6;
    context.lineJoin = 'round';
    context.stroke(wing);
    context.fillStyle = '#fff';
    context.fill(wing);
  });
  const field = distanceField(cut);
  const data = new Float32Array(w * h * 4);
  for (let i = 0; i < field.length; i++) {
    data[i * 4] = field[i] / scale;
    data[i * 4 + 1] = whole.data[i * 4] / 255;
    data[i * 4 + 2] = cut.data[i * 4] / 255;
    data[i * 4 + 3] = 1;
  }
  const texture = createTexture(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data);
  return { texture, size: [w / scale, h / scale], texel: 1 / scale };
}
