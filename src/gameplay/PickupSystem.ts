import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PickupKind } from '@/contracts/events';

import { dampFactor } from './mathUtils';
import type { World } from './World';

export interface Pickup {
  id: number;
  kind: PickupKind;
  amount: number;
  position: Vector3;
  previousPosition: Vector3;
  velocity: Vector3;
  age: number;
}

const MAGNET_RANGE = 260;
/** Alien cores come to the ship from anywhere: missing one would hurt for hours. */
const CORE_MAGNET_RANGE = 6000;
const COLLECT_RANGE = 14;
const LIFETIME = 90;
/** Pieces of scrap per drop: several small ones feel richer than one large one. */
const MAX_PIECES = 6;

/** Scrap, cores and supplies that float where something was destroyed. */
export class PickupSystem {
  readonly active = new Map<number, Pickup>();

  drop(world: World, kind: PickupKind, amount: number, position: Vector3, drift: Vector3): void {
    const pieces = kind === 'scrap' ? Math.min(MAX_PIECES, Math.ceil(amount / 2)) : 1;
    for (let i = 0; i < pieces; i++) {
      const share = Math.floor(amount / pieces) + (i < amount % pieces ? 1 : 0);
      if (share <= 0) continue;
      const pickup: Pickup = {
        id: world.takeId(),
        kind,
        amount: share,
        position: position.clone(),
        previousPosition: position.clone(),
        velocity: new Vector3(
          drift.x * 0.25 + world.rng.gaussian() * 16,
          drift.y * 0.25 + world.rng.gaussian() * 16,
          drift.z * 0.25 + world.rng.gaussian() * 16,
        ),
        age: 0,
      };
      this.active.set(pickup.id, pickup);
      world.events.emit('pickupDropped', { pickupId: pickup.id });
    }
  }

  step(world: World, dt: number): void {
    const { player } = world;
    for (const pickup of this.active.values()) {
      pickup.age += dt;
      pickup.previousPosition.copyFrom(pickup.position);
      if (pickup.age > LIFETIME) {
        this.active.delete(pickup.id);
        continue;
      }
      pickup.velocity.scaleInPlace(1 - dampFactor(1.4, dt));
      if (player?.isAlive && pickup.age > 0.5) {
        player.position.subtractToRef(pickup.position, pull);
        const distance = pull.length();
        if (distance < COLLECT_RANGE) {
          this.active.delete(pickup.id);
          world.events.emit('pickupCollected', {
            pickupId: pickup.id,
            kind: pickup.kind,
            amount: pickup.amount,
            position: pickup.position.clone(),
          });
          player.collect(pickup.kind, pickup.amount);
          continue;
        }
        const range = pickup.kind === 'core' ? CORE_MAGNET_RANGE : MAGNET_RANGE;
        if (distance < range) {
          // Faster than the ship, so a piece in range always arrives.
          const pull01 = Math.max(0, 1 - distance / MAGNET_RANGE);
          const speed = player.velocity.length() + 60 + 260 * pull01 + distance * 0.4;
          const share = dampFactor(0.18, dt);
          pull.scaleInPlace(speed / distance);
          pickup.velocity.addInPlaceFromFloats(
            (pull.x - pickup.velocity.x) * share,
            (pull.y - pickup.velocity.y) * share,
            (pull.z - pickup.velocity.z) * share,
          );
        }
      }
      pickup.position.addInPlaceFromFloats(
        pickup.velocity.x * dt,
        pickup.velocity.y * dt,
        pickup.velocity.z * dt,
      );
    }
  }
}

const pull = new Vector3();
