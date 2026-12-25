import { Constants } from '@babylonjs/core/Engines/constants';
import '@babylonjs/core/Engines/Extensions/engine.rawTexture';
import { RawTexture3D } from '@babylonjs/core/Materials/Textures/rawTexture3D';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';

const SIZE = 64;
/** Units of the shader after which each channel repeats; the shader divides by the same numbers. */
export const NOISE_PERIOD = 16;
export const FRACTAL_PERIOD = 8;

let cached: Uint8Array | null = null;

/**
 * Noise for scorch marks and worn paint: plain value noise in red, three octaves of it in green.
 * Computed per pixel in the shader it took longer than all the light on a damaged hull.
 */
export function createHullNoise(scene: Scene): RawTexture3D {
  cached ??= computeHullNoise();
  const texture = new RawTexture3D(
    cached,
    SIZE,
    SIZE,
    SIZE,
    Constants.TEXTUREFORMAT_RG,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  texture.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE;
  texture.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE;
  texture.wrapR = Constants.TEXTURE_WRAP_ADDRESSMODE;
  return texture;
}

export function computeHullNoise(): Uint8Array {
  const rng = new Rng('hull-noise');
  const plain = octave(rng, NOISE_PERIOD);
  const first = octave(rng, FRACTAL_PERIOD);
  const second = octave(rng, FRACTAL_PERIOD * 2);
  const third = octave(rng, FRACTAL_PERIOD * 4);
  const data = new Uint8Array(SIZE ** 3 * 2);
  for (let i = 0; i < SIZE ** 3; i++) {
    const fractal = (first[i] ?? 0) * 0.55 + (second[i] ?? 0) * 0.29 + (third[i] ?? 0) * 0.16;
    data[i * 2] = Math.round((plain[i] ?? 0) * 255);
    data[i * 2 + 1] = Math.round(fractal * 255);
  }
  return data;
}

/** Random values on a grid of `cells` per side, smoothly blended over the whole block. */
function octave(rng: Rng, cells: number): Float32Array {
  const grid = Float32Array.from({ length: cells ** 3 }, () => rng.next());
  // Along each axis: the two grid lines next to a texel and how far it lies between them.
  const low = new Uint16Array(SIZE);
  const high = new Uint16Array(SIZE);
  const blend = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    const at = ((i + 0.5) / SIZE) * cells;
    const cell = Math.floor(at);
    const share = at - cell;
    low[i] = cell;
    high[i] = (cell + 1) % cells;
    blend[i] = share * share * (3 - 2 * share);
  }
  const out = new Float32Array(SIZE ** 3);
  const value = (x: number, y: number, z: number): number => grid[(z * cells + y) * cells + x] ?? 0;
  let i = 0;
  for (let z = 0; z < SIZE; z++) {
    const [z0 = 0, z1 = 0, fz = 0] = [low[z], high[z], blend[z]];
    for (let y = 0; y < SIZE; y++) {
      const [y0 = 0, y1 = 0, fy = 0] = [low[y], high[y], blend[y]];
      for (let x = 0; x < SIZE; x++) {
        const [x0 = 0, x1 = 0, fx = 0] = [low[x], high[x], blend[x]];
        const a = mix(value(x0, y0, z0), value(x1, y0, z0), fx);
        const b = mix(value(x0, y1, z0), value(x1, y1, z0), fx);
        const c = mix(value(x0, y0, z1), value(x1, y0, z1), fx);
        const d = mix(value(x0, y1, z1), value(x1, y1, z1), fx);
        out[i++] = mix(mix(a, b, fy), mix(c, d, fy), fz);
      }
    }
  }
  return out;
}

const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
