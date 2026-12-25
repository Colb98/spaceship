import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Rng } from '@/core/Rng';

import { Debris, DebrisKind } from './Debris';
import type { Distortion } from './Distortion';
import { Fireballs } from './Fireballs';
import type { Flipbooks } from './flipbooks';
import { Glows } from './Glows';
import { LightPool } from './LightPool';
import { Lightning } from './Lightning';
import type { ParticleBatch } from './ParticleBatch';
import { Puffs } from './Puffs';
import { Ribbons } from './Ribbons';
import type { SceneDepth } from './SceneDepth';
import { Sparks, travelled } from './Sparks';
import type { VfxFrame } from './VfxFrame';
import { createVolumeNoise } from './VolumeNoise';

/** The building blocks that every recipe (impact, explosion, damage) is made of. */
export class EffectKit {
  readonly sparks: Sparks;
  readonly glows: Glows;
  readonly puffs: Puffs;
  /** Volumes for close explosions, on machines that can afford them. */
  readonly fireballs: Fireballs | null;
  readonly ribbons: Ribbons;
  readonly lightning: Lightning;
  readonly lights: LightPool;
  readonly debris: Readonly<Record<DebrisKind, Debris>>;
  private readonly noise: BaseTexture;
  private readonly batches: readonly ParticleBatch<never>[];
  /** Only for looks, so it is separate from the random numbers of the simulation. */
  readonly rng = new Rng('vfx');
  /** 1 = everything, less for slower machines. Scales the number of particles. */
  density = 1;

  constructor(
    readonly frame: VfxFrame,
    readonly distortion: Distortion | null,
    flipbooks: Flipbooks,
    depth: SceneDepth | null,
    /** Set on machines that can afford fire as real volumes. */
    volumeCamera: Camera | null = null,
  ) {
    this.sparks = new Sparks(frame, 10_240);
    this.glows = new Glows(frame, 1024);
    this.noise = createVolumeNoise(frame.scene);
    this.puffs = new Puffs(frame, 2048, flipbooks, this.noise);
    this.fireballs = volumeCamera ? new Fireballs(frame, volumeCamera, this.noise) : null;
    this.ribbons = new Ribbons(frame, 3072);
    this.lightning = new Lightning(frame, 224);
    this.lights = new LightPool(frame);
    this.debris = {
      [DebrisKind.Metal]: new Debris(frame, DebrisKind.Metal, 640, depth),
      [DebrisKind.Rock]: new Debris(frame, DebrisKind.Rock, 512, depth),
      [DebrisKind.Ice]: new Debris(frame, DebrisKind.Ice, 320, depth),
      [DebrisKind.Crystal]: new Debris(frame, DebrisKind.Crystal, 320, depth),
      [DebrisKind.Flesh]: new Debris(frame, DebrisKind.Flesh, 320, depth),
    };
    this.batches = [
      this.sparks.batch,
      this.glows.batch,
      this.puffs.batch,
      this.ribbons.batch,
      this.lightning.batch,
      ...Object.values(this.debris).map((debris) => debris.batch),
    ];
  }

  /** Number of particles for a wanted count at the current density, at least 1. */
  count(wanted: number): number {
    return Math.max(1, Math.round(wanted * this.density));
  }

  /**
   * Things far away are drawn larger and faster than life, or hits on a target at 400 m would
   * be a few dark pixels.
   */
  gainAt(position: Vector3): number {
    const far = Vector3.Distance(position, this.frame.eye);
    return Math.min(3.2, Math.max(1, far / 45) ** 0.62);
  }

  /** Uniform direction on the sphere. */
  anyDirectionToRef(out: Vector3): Vector3 {
    const { rng } = this;
    const y = rng.range(-1, 1);
    const angle = rng.range(0, Math.PI * 2);
    const flat = Math.sqrt(1 - y * y);
    return out.set(flat * Math.cos(angle), y, flat * Math.sin(angle));
  }

  /** Direction around `main`; a `spread` of 0 is exact, 1 covers half of all directions. */
  aroundToRef(main: Vector3, spread: number, out: Vector3): Vector3 {
    this.anyDirectionToRef(out);
    out.scaleInPlace(spread * Math.sqrt(this.rng.next())).addInPlace(main);
    return out.lengthSquared() > 1e-6 ? out.normalize() : out.copyFrom(main);
  }

  flush(): void {
    const { now } = this.frame;
    for (const batch of this.batches) batch.flush(now);
    this.fireballs?.flush();
  }

  warmUp(): void {
    for (const batch of this.batches) batch.warmUp();
    this.fireballs?.warmUp();
  }

  coolDown(): void {
    for (const batch of this.batches) batch.coolDown();
    this.fireballs?.coolDown();
  }

  clear(): void {
    for (const batch of this.batches) batch.clear();
    this.fireballs?.clear();
    this.lights.clear();
    this.distortion?.clear();
  }

  /** Particles the graphics card works on now, dead ones in the rings included. */
  get particleCount(): number {
    let sum = 0;
    for (const batch of this.batches) sum += batch.activeCount;
    return sum;
  }

  dispose(): void {
    for (const batch of this.batches) batch.dispose();
    this.fireballs?.dispose();
    this.lights.dispose();
    this.noise.dispose();
  }
}

/** Where a particle is `age` seconds after its birth, by the same formula as the shaders. */
export function pathToRef(
  start: Vector3,
  velocity: Vector3,
  drag: number,
  drift: Vector3,
  age: number,
  out: Vector3,
): Vector3 {
  const way = travelled(age, drag);
  return out.set(
    start.x + velocity.x * way + drift.x * age,
    start.y + velocity.y * way + drift.y * age,
    start.z + velocity.z * way + drift.z * age,
  );
}
