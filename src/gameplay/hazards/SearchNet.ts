import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Contact } from '../collision';
import type { RadarDish } from '../enemies/RadarDish';
import { isInSight } from '../enemies/GunTower';
import type { Hazard } from '../Hazard';
import { clamp } from '../mathUtils';
import type { World } from '../World';

export const GAZE_RANGE = 1500;
/** Half the opening angle of a cone of light, radians. */
export const GAZE_ANGLE = 0.14;
/** Seconds in the light, all in all, until everybody is awake. */
const SECONDS_TO_FULL = 7;
const DECAY_PER_SECOND = 0.014;

/**
 * What the radar dishes see together. The alarm rises while the player is in the light of one,
 * and falls slowly in the dark. Rocks and walls give shelter. Not an attack, so the cones must
 * never be red.
 */
export class SearchNet implements Hazard {
  readonly kind = 'searchNet';
  isActive = true;
  /** 0 to 1. */
  alarm = 0;
  /** A dish has the player in its light right now. */
  isSeen = false;
  /** Where the player was seen last. */
  readonly lastSeen = new Vector3();

  constructor(readonly dishes: RadarDish[]) {}

  /** Makes some noise: a dish that goes silent is noticed as well. */
  raise(amount: number): void {
    this.alarm = clamp(this.alarm + amount, 0, 1);
  }

  step(world: World, dt: number): void {
    const { player } = world;
    this.isSeen = false;
    if (!player?.isAlive || player.docking) return;
    for (const dish of this.dishes) {
      if (!dish.isAlive || dish.stunned > 0) continue;
      if (!isInGaze(dish, player.position)) continue;
      const { obstacles } = world;
      if (obstacles.sweep(dish.head, player.position, 1, contact)) continue;
      if (!isInSight(world, dish.head, player)) continue;
      this.isSeen = true;
      break;
    }
    if (this.isSeen) {
      this.lastSeen.copyFrom(player.position);
      this.raise(dt / (SECONDS_TO_FULL * world.director.pause));
    } else if (this.alarm < 1) {
      this.raise(-DECAY_PER_SECOND * dt);
    }
  }
}

/** Whether a place lies in the cone of a dish, walls and rocks aside. */
export function isInGaze(dish: RadarDish, place: Vector3, margin = 1): boolean {
  place.subtractToRef(dish.head, offset);
  const along = Vector3.Dot(offset, dish.gaze);
  if (along < 0 || along > GAZE_RANGE) return false;
  const across = Math.sqrt(Math.max(0, offset.lengthSquared() - along * along));
  return across < Math.tan(GAZE_ANGLE) * along * margin + 6;
}

const contact = new Contact();
const offset = new Vector3();
