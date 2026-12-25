import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { SHIP_PARTS } from '@/contracts/parts';

import type { Hazard } from '../Hazard';
import { directionToSun, isShaded } from '../shade';
import { Station } from '../Station';
import type { World } from '../World';

const TICK = 0.25;
/** Damage per second behind the front: quick to run out of, deadly to stay in. */
const BURN = 38;

/**
 * A wall of fire that the star has thrown out. The front is a plane that sweeps the whole area
 * away from the sun; whatever it has passed burns, except in the shadow of something large.
 */
export class FireWave implements Hazard {
  readonly kind = 'fireWave';
  isActive = true;
  /** Unit vector in which the front moves: straight away from the star. */
  readonly direction: Vector3;
  /** A point of the front. */
  readonly front: Vector3;
  /** Thickness of the burning layer behind the front, metres. */
  readonly depth = 1500;
  private readonly sun: Vector3;
  private tick = 0;

  constructor(
    world: World,
    /** Place the front starts from. */
    from: Vector3,
    /** Metres per second. */
    public speed: number,
    /** Metres after which the wave has burnt out. */
    private range: number,
  ) {
    this.sun = directionToSun(world);
    this.direction = this.sun.scale(-1);
    this.front = from.clone();
  }

  /** Metres between the front and a point, negative once it has passed. */
  leadOf(point: Vector3): number {
    return Vector3.Dot(point.subtractToRef(this.front, offset), this.direction);
  }

  step(world: World, dt: number): void {
    this.front.addInPlace(this.direction.scaleToRef(this.speed * dt, offset));
    this.range -= this.speed * dt;
    if (this.range <= 0) this.isActive = false;
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = TICK;
    for (const entity of [...world.entities]) {
      if (!entity.isAlive || entity.isUntouchable || entity instanceof Station) continue;
      const lead = this.leadOf(entity.position);
      if (lead > 0 || lead < -this.depth) continue;
      if (isShaded(world, entity.position, this.sun, entity)) continue;
      const part = entity === world.player ? world.rng.pick(SHIP_PARTS) : 'hull';
      this.sun.scaleToRef(entity.boundingRadius * 0.6, place).addInPlace(entity.position);
      world.damageEntity(entity, part, BURN * TICK, 'laser', place, this.sun, this.direction, 0);
    }
  }
}

const offset = new Vector3();
const place = new Vector3();
