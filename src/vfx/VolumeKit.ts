import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';

import { CloudVolumes } from './CloudVolumes';
import { Decals } from './Decals';
import { EnergyDomes } from './EnergyDomes';
import { IceCrust } from './IceCrust';
import { LightShafts } from './LightShafts';
import { MoltenBodies } from './MoltenBodies';
import type { QualityLevel } from './RenderPipeline';
import { Rings } from './Rings';
import type { SceneDepth } from './SceneDepth';
import { ShadowDust } from './ShadowDust';
import { Shells } from './Shells';
import { Threads } from './Threads';
import type { VfxFrame } from './VfxFrame';
import { createVolumeNoise } from './VolumeNoise';
import { WindStreaks } from './WindStreaks';

/**
 * Batches for things that last: clouds, rays, balls of energy, molten metal. Unlike the
 * particles of `EffectKit` they are written anew every frame, between `begin` and `end`. A
 * batch that nothing was added to costs no draw call.
 */
export class VolumeKit {
  readonly clouds: CloudVolumes;
  readonly shafts: LightShafts;
  readonly shells: Shells;
  readonly rings: Rings;
  readonly molten: MoltenBodies;
  readonly decals: Decals;
  readonly ice: IceCrust;
  readonly wind: WindStreaks;
  readonly shadowDust: ShadowDust;
  readonly domes: EnergyDomes;
  readonly threads: Threads;
  /** For other shaders that need noise in space, see `VOLUME_NOISE_GLSL`. */
  readonly noise: BaseTexture;
  private readonly batches: readonly { begin(): void; end(): void; warmUp(): void }[];

  /** `skyLight` is the environment of the star system, for clouds and ice that fit in. */
  constructor(
    frame: VfxFrame,
    skyLight: BaseTexture | null,
    depth: SceneDepth | null,
    quality: QualityLevel,
  ) {
    const noise = createVolumeNoise(frame.scene);
    this.noise = noise;
    this.clouds = new CloudVolumes(frame, noise, skyLight, quality);
    this.shafts = new LightShafts(frame, noise);
    this.shells = new Shells(frame, noise);
    this.rings = new Rings(frame);
    this.molten = new MoltenBodies(frame, noise);
    this.decals = new Decals(frame, noise);
    this.ice = new IceCrust(frame, skyLight, depth);
    this.wind = new WindStreaks(frame);
    this.shadowDust = new ShadowDust(frame, noise);
    this.domes = new EnergyDomes(frame, noise);
    this.threads = new Threads(frame);
    this.batches = [
      this.clouds,
      this.shafts,
      this.shells,
      this.rings,
      this.molten,
      this.decals,
      this.ice,
      this.shadowDust,
      this.domes,
      this.threads,
    ];
  }

  begin(): void {
    for (const batch of this.batches) batch.begin();
  }

  end(): void {
    for (const batch of this.batches) batch.end();
  }

  /** Draws one invisible instance of everything, so that the shaders compile while loading. */
  warmUp(): void {
    for (const batch of this.batches) batch.warmUp();
    this.wind.warmUp();
  }

  dispose(): void {
    this.clouds.dispose();
    this.shafts.dispose();
    this.shells.dispose();
    this.rings.dispose();
    this.molten.dispose();
    this.decals.dispose();
    this.ice.dispose();
    this.wind.dispose();
    this.shadowDust.dispose();
    this.domes.dispose();
    this.threads.dispose();
    this.noise.dispose();
  }
}
