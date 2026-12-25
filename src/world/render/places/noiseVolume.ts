import { Constants } from '@babylonjs/core/Engines/constants';
import '@babylonjs/core/Engines/Extensions/engine.rawTexture';
import { RawTexture3D } from '@babylonjs/core/Materials/Textures/rawTexture3D';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';

const SIZE = 64;

/** Bytes are the same for every scene, so they are computed once per session. */
let cached: Uint8Array | null = null;

/**
 * Tiling 3D noise for volumes that a shader marches through: soft billows in red, sharp threads
 * in green, fine billows in blue, round cells in alpha.
 */
export function createNoiseVolume(scene: Scene): RawTexture3D {
  cached ??= computeNoise();
  const texture = new RawTexture3D(
    cached,
    SIZE,
    SIZE,
    SIZE,
    Constants.TEXTUREFORMAT_RGBA,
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

function computeNoise(): Uint8Array {
  const rng = new Rng('noise-volume');
  const billows = octaves(rng, [4, 8, 16], 0.55);
  const threads = octaves(rng, [5, 10, 20], 0.5, true);
  const fine = octaves(rng, [12, 24], 0.55);
  const round = cells(rng, 6);
  const data = new Uint8Array(SIZE ** 3 * 4);
  for (let i = 0; i < SIZE ** 3; i++) {
    data[i * 4] = toByte(0.5 + (billows[i] ?? 0) * 1.1);
    data[i * 4 + 1] = toByte(threads[i] ?? 0);
    data[i * 4 + 2] = toByte(0.5 + (fine[i] ?? 0) * 1.1);
    data[i * 4 + 3] = toByte(round[i] ?? 0);
  }
  return data;
}

function toByte(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
}

/** Sum of tiling gradient noise; `isSharp` folds each octave into crests. */
function octaves(
  rng: Rng,
  periods: readonly number[],
  fall: number,
  isSharp = false,
): Float32Array {
  const sum = new Float32Array(SIZE ** 3);
  let size = isSharp ? 0.6 : 0.75;
  for (const period of periods) {
    const gradients = new Float32Array(period ** 3 * 3);
    for (let i = 0; i < gradients.length; i++) gradients[i] = rng.range(-1, 1);
    // Weights along one axis are the same for all rows, so they are looked up.
    const cell = new Int32Array(SIZE);
    const share = new Float32Array(SIZE);
    const ease = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i++) {
      const at = (i / SIZE) * period;
      const f = at - Math.floor(at);
      cell[i] = Math.floor(at);
      share[i] = f;
      ease[i] = f * f * f * (f * (f * 6 - 15) + 10);
    }
    let index = 0;
    for (let z = 0; z < SIZE; z++) {
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++, index++) {
          let value = 0;
          for (let corner = 0; corner < 8; corner++) {
            const ox = corner & 1;
            const oy = (corner >> 1) & 1;
            const oz = corner >> 2;
            const cx = ((cell[x] ?? 0) + ox) % period;
            const cy = ((cell[y] ?? 0) + oy) % period;
            const cz = ((cell[z] ?? 0) + oz) % period;
            const g = ((cz * period + cy) * period + cx) * 3;
            const ex = ease[x] ?? 0;
            const ey = ease[y] ?? 0;
            const ez = ease[z] ?? 0;
            const weight = (ox ? ex : 1 - ex) * (oy ? ey : 1 - ey) * (oz ? ez : 1 - ez);
            value +=
              weight *
              ((gradients[g] ?? 0) * ((share[x] ?? 0) - ox) +
                (gradients[g + 1] ?? 0) * ((share[y] ?? 0) - oy) +
                (gradients[g + 2] ?? 0) * ((share[z] ?? 0) - oz));
          }
          const part = isSharp ? Math.max(0, 1 - Math.abs(value) * 2.6) ** 2 : value;
          sum[index] = (sum[index] ?? 0) + part * size;
        }
      }
    }
    size *= fall;
  }
  return sum;
}

/** Bright round blobs: 1 at a random point of each cell, 0 half way to its neighbours. */
function cells(rng: Rng, period: number): Float32Array {
  const points = new Float32Array(period ** 3 * 3);
  for (let i = 0; i < points.length; i++) points[i] = rng.next();
  const out = new Float32Array(SIZE ** 3);
  let index = 0;
  for (let z = 0; z < SIZE; z++) {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++, index++) {
        const px = (x / SIZE) * period;
        const py = (y / SIZE) * period;
        const pz = (z / SIZE) * period;
        let nearest = 9;
        for (let k = 0; k < 27; k++) {
          const cx = Math.floor(px) + (k % 3) - 1;
          const cy = Math.floor(py) + (Math.floor(k / 3) % 3) - 1;
          const cz = Math.floor(pz) + Math.floor(k / 9) - 1;
          const wrap = (v: number): number => (v + period) % period;
          const g = ((wrap(cz) * period + wrap(cy)) * period + wrap(cx)) * 3;
          const dx = cx + (points[g] ?? 0) - px;
          const dy = cy + (points[g + 1] ?? 0) - py;
          const dz = cz + (points[g + 2] ?? 0) - pz;
          nearest = Math.min(nearest, dx * dx + dy * dy + dz * dz);
        }
        out[index] = Math.max(0, 1 - Math.sqrt(nearest) * 1.05);
      }
    }
  }
  return out;
}
