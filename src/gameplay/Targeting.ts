import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Entity } from './Entity';
import { clamp, forwardToRef } from './mathUtils';
import type { PlayerShip } from './PlayerShip';
import type { World } from './World';

const TARGET_RANGE = 4500;
const LOCK_RANGE = 1700;
const LOCK_ANGLE = 0.3;

/** Chooses the enemy under attack and builds up the missile lock on it. */
export class Targeting {
  targetId = 0;
  /** 0 to 1. Missiles only follow at 1. */
  lockProgress = 0;

  step(world: World, ship: PlayerShip, wantsNext: boolean, dt: number): void {
    let target = world.entity(this.targetId) ?? null;
    if (!target?.isAlive || Vector3.Distance(target.position, ship.position) > TARGET_RANGE) {
      target = null;
    }
    if (wantsNext || !target) target = this.choose(world, ship, wantsNext ? target : null);
    const id = target?.id ?? 0;
    if (id !== this.targetId) {
      this.targetId = id;
      this.lockProgress = 0;
    }
    if (!target) return;
    const inSight =
      angleTo(ship, target) < LOCK_ANGLE + target.boundingRadius / distance &&
      distance < LOCK_RANGE + target.boundingRadius;
    this.lockProgress = clamp(
      this.lockProgress +
        (inSight ? dt / ship.loadout.lockSeconds : -dt / (ship.loadout.lockSeconds * 0.6)),
      0,
      1,
    );
  }

  /** Enemy closest to the crosshair, near ones first; skips `current` when cycling. */
  private choose(world: World, ship: PlayerShip, current: Entity | null): Entity | null {
    let best: Entity | null = null;
    let bestScore = Infinity;
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.faction !== 'alien' || entity === current) continue;
      const angle = angleTo(ship, entity);
      if (distance > TARGET_RANGE) continue;
      const score = angle + distance / 2500;
      if (score >= bestScore) continue;
      bestScore = score;
      best = entity;
    }
    return best ?? current;
  }
}

/** Angle between the aim and an entity; leaves its distance in `distance`. */
function angleTo(ship: PlayerShip, entity: Entity): number {
  entity.position.subtractToRef(ship.position, offset);
  distance = Math.max(1, offset.length());
  forwardToRef(ship.flight.aim, forward);
  return Math.acos(clamp(Vector3.Dot(offset, forward) / distance, -1, 1));
}

let distance = 1;
const offset = new Vector3();
const forward = new Vector3();
