import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';

import alienNormalUrl from '@assets/textures/hull/hull_alien_normal.webp?url';
import decalsUrl from '@assets/textures/hull/hull_decals.webp?url';
import detailUrl from '@assets/textures/hull/hull_detail.webp?url';
import machineryNormalUrl from '@assets/textures/hull/hull_machinery_normal.webp?url';
import panelsMaskUrl from '@assets/textures/hull/hull_panels_mask.webp?url';
import panelsNormalUrl from '@assets/textures/hull/hull_panels_normal.webp?url';

import { createHullNoise } from './hullNoise';

/** The one texture set of every ship, boss and station. Made by make_hull_textures.py. */
export class HullTextures {
  /** By the name of the sampler in the shader. */
  readonly samplers: Readonly<Record<string, BaseTexture>>;

  constructor(scene: Scene) {
    const load = (url: string): Texture => {
      const texture = new Texture(url, scene, {
        samplingMode: Texture.TRILINEAR_SAMPLINGMODE,
        gammaSpace: false,
      });
      // Hull plates are mostly seen at grazing angles.
      texture.anisotropicFilteringLevel = 8;
      return texture;
    };
    this.samplers = {
      hullPanelsNormal: load(panelsNormalUrl),
      hullPanelsMask: load(panelsMaskUrl),
      hullMachineryNormal: load(machineryNormalUrl),
      hullAlienNormal: load(alienNormalUrl),
      hullDetail: load(detailUrl),
      hullDecals: load(decalsUrl),
      hullNoise: createHullNoise(scene),
    };
  }

  isReady(): boolean {
    return Object.values(this.samplers).every((texture) => texture.isReady());
  }

  dispose(): void {
    for (const texture of Object.values(this.samplers)) texture.dispose();
  }
}
