import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture3D } from '@babylonjs/core/Materials/Textures/rawTexture3D';
import type { Scene } from '@babylonjs/core/scene';

/** Edge of the noise block. It repeats seamlessly in all three directions. */
const SIZE = 64;

/**
 * Sampler of the block and what its channels hold: r heaped billows for the shape of clouds,
 * g fine cells that eat into their edges, b smooth noise that bends things, a sharp ridges for
 * veins of light and cracks.
 */
export const VOLUME_NOISE_GLSL = `
precision highp sampler3D;
uniform highp sampler3D volumeNoise;
`;

let cached: Uint8Array | null = null;

/** Seamless noise in space for everything that is marched through. Computed once per session. */
export function createVolumeNoise(scene: Scene): RawTexture3D {
  cached ??= bake();
  const texture = new RawTexture3D(
    cached,
    SIZE,
    SIZE,
    SIZE,
    Constants.TEXTUREFORMAT_RGBA,
    scene,
    true,
    false,
    // One level of detail at a time: half the work of trilinear, and nobody sees the seam.
    Constants.TEXTURE_LINEAR_LINEAR_MIPNEAREST,
  );
  texture.name = 'volumeNoise';
  texture.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE;
  texture.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE;
  texture.wrapR = Constants.TEXTURE_WRAP_ADDRESSMODE;
  return texture;
}

function bake(): Uint8Array {
  const out = new Uint8Array(SIZE ** 3 * 4);
  const cells4 = cellPoints(4, 11);
  const cells8 = cellPoints(8, 23);
  const cells16 = cellPoints(16, 37);
  let at = 0;
  for (let z = 0; z < SIZE; z++) {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const [u, v, w] = [x / SIZE, y / SIZE, z / SIZE];
        const smooth = perlin(u, v, w, 4, 1) * 0.62 + perlin(u, v, w, 8, 2) * 0.38;
        const fine = perlin(u, v, w, 16, 3);
        const near4 = 1 - nearest(u, v, w, 4, cells4);
        const near8 = 1 - nearest(u, v, w, 8, cells8);
        const near16 = 1 - nearest(u, v, w, 16, cells16);
        const heaps = near4 * 0.6 + near8 * 0.28 + near16 * 0.12;
        const ridge = 1 - Math.abs(perlin(u, v, w, 4, 5) * 0.7 + perlin(u, v, w, 8, 6) * 0.3) * 2.6;
        out[at++] = byte(heaps * 0.72 + (smooth * 0.9 + 0.5) * 0.28);
        out[at++] = byte(near8 * 0.55 + near16 * 0.45);
        out[at++] = byte(0.5 + smooth * 0.85 + fine * 0.2);
        out[at++] = byte(ridge);
      }
    }
  }
  return out;
}

function byte(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
}

function hash(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (seed * 1274126177), 1103515245);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Gradient noise that repeats after `period` cells, about -0.7 to 0.7. */
function perlin(u: number, v: number, w: number, period: number, seed: number): number {
  const [x, y, z] = [u * period, v * period, w * period];
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [fx, fy, fz] = [x - ix, y - iy, z - iz];
  const [sx, sy, sz] = [fade(fx), fade(fy), fade(fz)];
  let sum = 0;
  for (let corner = 0; corner < 8; corner++) {
    const cx = corner & 1;
    const cy = (corner >> 1) & 1;
    const cz = corner >> 2;
    const h = hash((ix + cx) % period, (iy + cy) % period, (iz + cz) % period, seed) % 12;
    const [dx, dy, dz] = [fx - cx, fy - cy, fz - cz];
    // The twelve directions to the edges of a cube.
    const a = h < 8 ? dx : dy;
    const b = h < 4 ? dy : dz;
    const slope = ((h & 1) === 0 ? a : -a) + ((h & 2) === 0 ? b : -b);
    sum += slope * (cx ? sx : 1 - sx) * (cy ? sy : 1 - sy) * (cz ? sz : 1 - sz);
  }
  return sum;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** One random point in each cell of a grid. */
function cellPoints(period: number, seed: number): Float32Array {
  const points = new Float32Array(period ** 3 * 3);
  let at = 0;
  for (let z = 0; z < period; z++) {
    for (let y = 0; y < period; y++) {
      for (let x = 0; x < period; x++) {
        for (let k = 0; k < 3; k++) points[at++] = (hash(x, y, z, seed + k * 101) % 4096) / 4096;
      }
    }
  }
  return points;
}

/** Distance to the nearest of the points, in cells, at most 1. */
function nearest(u: number, v: number, w: number, period: number, points: Float32Array): number {
  const [x, y, z] = [u * period, v * period, w * period];
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  let best = 1;
  for (let cz = iz - 1; cz <= iz + 1; cz++) {
    const row = ((cz + period) % period) * period;
    for (let cy = iy - 1; cy <= iy + 1; cy++) {
      const line = (row + ((cy + period) % period)) * period;
      for (let cx = ix - 1; cx <= ix + 1; cx++) {
        const i = (line + ((cx + period) % period)) * 3;
        const dx = cx + (points[i] ?? 0) - x;
        const dy = cy + (points[i + 1] ?? 0) - y;
        const dz = cz + (points[i + 2] ?? 0) - z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
      }
    }
  }
  return Math.sqrt(best);
}
