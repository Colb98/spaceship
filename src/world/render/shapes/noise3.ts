import { Rng } from '@/core/Rng';

/** Gradient noise on the CPU, for the base shapes of rocks. */
const table = new Uint8Array(512);
const rng = new Rng('shape-noise');
for (let i = 0; i < 256; i++) table[i] = i;
for (let i = 255; i > 0; i--) {
  const j = rng.int(0, i);
  const a = table[i] ?? 0;
  table[i] = table[j] ?? 0;
  table[j] = a;
}
table.copyWithin(256, 0, 256);

function gradient(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const at = (i: number): number => table[i] ?? 0;

/** Smooth noise from about -1 to 1. */
export function noise3(x: number, y: number, z: number): number {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const fz = Math.floor(z);
  const X = fx & 255;
  const Y = fy & 255;
  const Z = fz & 255;
  x -= fx;
  y -= fy;
  z -= fz;
  const u = fade(x);
  const v = fade(y);
  const w = fade(z);
  const a = at(X) + Y;
  const aa = at(a) + Z;
  const ab = at(a + 1) + Z;
  const b = at(X + 1) + Y;
  const ba = at(b) + Z;
  const bb = at(b + 1) + Z;
  return mix(
    mix(
      mix(gradient(at(aa), x, y, z), gradient(at(ba), x - 1, y, z), u),
      mix(gradient(at(ab), x, y - 1, z), gradient(at(bb), x - 1, y - 1, z), u),
      v,
    ),
    mix(
      mix(gradient(at(aa + 1), x, y, z - 1), gradient(at(ba + 1), x - 1, y, z - 1), u),
      mix(gradient(at(ab + 1), x, y - 1, z - 1), gradient(at(bb + 1), x - 1, y - 1, z - 1), u),
      v,
    ),
    w,
  );
}

/** Sum of octaves, each half as strong and twice as fine as the last. */
export function fbm3(x: number, y: number, z: number, octaves: number): number {
  let sum = 0;
  let size = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise3(x, y, z) * size;
    x = x * 2.03 + 11.3;
    y = y * 2.03 - 4.7;
    z = z * 2.03 + 7.9;
    size *= 0.5;
  }
  return sum;
}
