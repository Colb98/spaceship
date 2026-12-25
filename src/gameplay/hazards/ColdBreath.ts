import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Hazard } from '../Hazard';
import type { World } from '../World';

/** The cone of cold while it blows, for the view. The damage was dealt when it began. */
export class ColdBreath implements Hazard {
  readonly kind = 'coldBreath';
  isActive = true;
  age = 0;

  constructor(
    readonly origin: Vector3,
    readonly direction: Vector3,
    readonly length: number,
    readonly halfAngle: number,
    readonly seconds: number,
  ) {}

  step(_world: World, dt: number): void {
    this.age += dt;
    if (this.age >= this.seconds) this.isActive = false;
  }
}

/** Ice on the gun barrels: the player cannot fire until it has melted. */
export class GunFrost implements Hazard {
  readonly kind = 'gunFrost';
  isActive = true;

  constructor(private secondsLeft: number) {}

  step(world: World, dt: number): void {
    this.secondsLeft -= dt;
    const { player } = world;
    if (!player?.isAlive) return;
    // The lock of an overheated gun does what frost has to do, on the HUD as well.
    const isFrozen = this.secondsLeft > 0;
    player.isOverheated = isFrozen;
    player.heat = isFrozen ? 1 : 0;
    if (!isFrozen) this.isActive = false;
  }
}
