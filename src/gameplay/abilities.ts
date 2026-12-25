import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { EnemyShip } from './enemies/EnemyShip';
import { Decoy, EscortDrone } from './helpers';
import { rotateToRef } from './mathUtils';
import type { PlayerShip } from './PlayerShip';
import type { World } from './World';

export type AbilityId = 'emp' | 'shieldBurst' | 'decoy' | 'escortDrone' | 'overdrive';

interface AbilityDef {
  cooldown: number;
  /** Seconds the effect lasts, 0 for instant ones. */
  duration: number;
  use: (world: World, ship: PlayerShip) => void;
}

export const EMP_RADIUS = 480;
const EMP_SECONDS = 3.4;
const PUSH_RADIUS = 260;
const PUSH_SPEED = 420;

export const ABILITIES: Readonly<Record<AbilityId, AbilityDef>> = {
  emp: {
    cooldown: 22,
    duration: 0,
    use(world, ship) {
      for (const entity of world.entities) {
        if (!(entity instanceof EnemyShip) || !entity.isAlive) continue;
        const reach = EMP_RADIUS + entity.boundingRadius;
        if (Vector3.DistanceSquared(entity.position, ship.position) > reach * reach) continue;
        entity.stun(world, EMP_SECONDS);
      }
      for (const shot of world.projectiles.pool) {
        if (!shot.isActive || shot.faction !== 'alien') continue;
        if (Vector3.Distance(shot.position, ship.position) < EMP_RADIUS) shot.isActive = false;
      }
    },
  },
  shieldBurst: {
    cooldown: 26,
    duration: 3,
    use(world, ship) {
      const capacity = ship.parts.shieldSpec?.capacity ?? 0;
      ship.parts.shield = capacity * 1.5;
      world.events.emit('shieldChanged', {
        entityId: ship.id,
        isUp: true,
        position: ship.position.clone(),
      });
      for (const entity of world.entities) {
        // Whatever is bolted down or as large as a warship stays where it is.
        if (!(entity instanceof EnemyShip) || entity.boundingRadius > 30) continue;
        entity.position.subtractToRef(ship.position, offset);
        const gap = offset.length();
        if (gap > PUSH_RADIUS || gap < 1e-3) continue;
        const push = PUSH_SPEED * (1 - gap / PUSH_RADIUS);
        entity.velocity.addInPlace(offset.scaleInPlace(push / gap));
      }
    },
  },
  decoy: {
    cooldown: 24,
    duration: 7,
    use(world, ship) {
      const decoy = new Decoy(7);
      rotateToRef(BEHIND, ship.rotation, decoy.position).addInPlace(ship.position);
      decoy.velocity.copyFrom(ship.velocity).scaleInPlace(0.8);
      world.spawn(decoy);
    },
  },
  escortDrone: {
    cooldown: 38,
    duration: 18,
    use(world, ship) {
      for (const side of [-1, 1]) {
        const drone = new EscortDrone(ship, side, 18);
        rotateToRef(offset.set(side * 14, 3, 0), ship.rotation, drone.position);
        drone.position.addInPlace(ship.position);
        drone.velocity.copyFrom(ship.velocity);
        world.spawn(drone);
      }
    },
  },
  overdrive: { cooldown: 34, duration: 7, use: () => undefined },
};

/** One equipped ability with its own clock. */
export class AbilitySlot {
  private cooldown = 0;
  private remaining = 0;

  constructor(readonly id: AbilityId) {}

  get isActive(): boolean {
    return this.remaining > 0;
  }

  /** 0 just used, 1 ready. */
  get readiness(): number {
    return 1 - this.cooldown / ABILITIES[this.id].cooldown;
  }

  step(world: World, ship: PlayerShip, isPressed: boolean, dt: number): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.remaining = Math.max(0, this.remaining - dt);
    if (!isPressed || this.cooldown > 0) return;
    const ability = ABILITIES[this.id];
    this.cooldown = ability.cooldown;
    this.remaining = ability.duration;
    ability.use(world, ship);
    world.events.emit('abilityUsed', {
      entityId: ship.id,
      ability: this.id,
      position: ship.position.clone(),
    });
  }
}

const BEHIND = new Vector3(0, 0, -14);
const offset = new Vector3();
