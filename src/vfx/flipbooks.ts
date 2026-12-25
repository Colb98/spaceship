import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture2DArray } from '@babylonjs/core/Materials/Textures/rawTexture2DArray';
import type { Scene } from '@babylonjs/core/scene';

import fireballAUrl from '@assets/textures/vfx/fireball_a.webp?url';
import fireballBUrl from '@assets/textures/vfx/fireball_b.webp?url';
import smokeAUrl from '@assets/textures/vfx/smoke_a.webp?url';

/** Layers of the texture arrays. */
export const FlipbookLayer = { FireballA: 0, FireballB: 1, SmokeA: 2 } as const;
export type FlipbookLayer = (typeof FlipbookLayer)[keyof typeof FlipbookLayer];

const SOURCES = [fireballAUrl, fireballBUrl, smokeAUrl];
/** Frames per side of a sheet. */
export const FLIPBOOK_GRID = 8;
export const FLIPBOOK_FRAMES = FLIPBOOK_GRID * FLIPBOOK_GRID;
/** Growth of the visible area over a flipbook, see `crop_at` in art/scripts/vfx_flipbooks.py. */
export const FLIPBOOK_CROP = { start: 0.36, rate: 3.4 } as const;
/** Motion stored as 1, as a share of a tile per frame. */
export const FLIPBOOK_MOTION_RANGE = 0.08;

const LARGE = 2048;
const SMALL = LARGE / 2;

/** Simulated fire and smoke. Load once and share it between missions. */
export interface Flipbooks {
  /** Heat, opacity, mean light, light from the front minus light from the back. */
  main: RawTexture2DArray;
  /** Light right minus left, light up minus down, motion x, motion y. Half the size of `main`. */
  detail: RawTexture2DArray;
  dispose(): void;
}

/**
 * Loads the sheets made by art/scripts/vfx_flipbooks.py. The files hold the channels as grey
 * planes one above the other; here they become the channels of two texture arrays.
 */
export async function loadFlipbooks(scene: Scene): Promise<Flipbooks> {
  const main = new Uint8Array(LARGE * LARGE * 4 * SOURCES.length);
  const detail = new Uint8Array(SMALL * SMALL * 4 * SOURCES.length);
  await Promise.all(
    SOURCES.map(async (url, layer) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = LARGE;
      canvas.height = LARGE;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('2D canvas is not available');
      const plane = (index: number): Uint8ClampedArray => {
        context.drawImage(image, 0, -index * LARGE);
        return context.getImageData(0, 0, LARGE, LARGE).data;
      };
      for (let channel = 0; channel < 4; channel++) {
        copyPlane(plane(channel), 0, 0, LARGE, main, layer * LARGE * LARGE * 4 + channel);
      }
      const small = plane(4);
      for (let channel = 0; channel < 4; channel++) {
        const x = (channel % 2) * SMALL;
        const y = channel < 2 ? 0 : SMALL;
        copyPlane(small, x, y, SMALL, detail, layer * SMALL * SMALL * 4 + channel);
      }
    }),
  );
  const create = (data: Uint8Array, size: number): RawTexture2DArray => {
    const texture = RawTexture2DArray.CreateRGBATexture(
      data,
      size,
      size,
      SOURCES.length,
      scene,
      true,
      false,
      Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
    );
    texture.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    return texture;
  };
  const textures = { main: create(main, LARGE), detail: create(detail, SMALL) };
  return {
    ...textures,
    dispose() {
      textures.main.dispose();
      textures.detail.dispose();
    },
  };
}

function copyPlane(
  source: Uint8ClampedArray,
  x: number,
  y: number,
  size: number,
  target: Uint8Array,
  offset: number,
): void {
  for (let row = 0; row < size; row++) {
    let from = ((y + row) * LARGE + x) * 4;
    let to = offset + row * size * 4;
    for (let column = 0; column < size; column++) {
      target[to] = source[from] ?? 0;
      from += 4;
      to += 4;
    }
  }
}
