import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import type { Entity } from '../Entity';
import { clamp, forwardToRef, rightToRef, upToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';

const SHAPES: readonly ColliderShape[] = [
  {
    kind: 'capsule',
    part: 'hull',
    from: new Vector3(0, 0, -3.75),
    to: new Vector3(0, 0, 6.25),
    radius: 2.625,
  },
  {
    kind: 'capsule',
    part: 'wing_l',
    from: new Vector3(-3, 0, -1.25),
    to: new Vector3(-8.75, 0, -1.875),
    radius: 1.625,
  },
  {
    kind: 'capsule',
    part: 'wing_r',
    from: new Vector3(3, 0, -1.25),
    to: new Vector3(8.75, 0, -1.875),
    radius: 1.625,
  },
  { kind: 'sphere', part: 'engine', center: new Vector3(0, 0, -6.75), radius: 2.375 },
];

type State = 'approach' | 'attack' | 'break' | 'evade';

/** Dogfighter: gets on the tail of its prey, fires bursts, and breaks away under fire. */
export class Interceptor extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 120, isVital: true },
    { id: 'wing_l', toughness: 60 },
    { id: 'wing_r', toughness: 60 },
    { id: 'engine', toughness: 60, overflow: 1 },
  ]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 10.6;
  override scrap = 7;
  protected readonly flight = { speed: 235, turnRate: 1.75, thrustResponse: 0.6 };

  private state: State = 'approach';
  private stateTime = 0;
  private burst = 0;
  private cooldown = 1;
  private missileCooldown = 6;
  private damageTaken = 0;
  private jink = 1;

  constructor() {
    super('alien_interceptor');
  }

  override onDamaged(damage: { amount: number }): void {
    this.damageTaken += damage.amount;
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    this.stateTime += dt;
    this.cooldown -= dt;
    this.missileCooldown -= dt;
    this.damageTaken = Math.max(0, this.damageTaken - 9 * dt);
    this.applyDamageToFlight(dt);
    if (!prey) {
      this.fly(world, forwardToRef(this.rotation, direction), this.flight.speed * 0.6, dt);
      return;
    }
    prey.position.subtractToRef(this.position, toPrey);
    const distance = toPrey.length();
    if (this.damageTaken > 24 && this.state !== 'evade') {
      this.damageTaken = 0;
      this.enter(world, 'evade');
    }

    let speed = this.flight.speed;
    switch (this.state) {
      case 'approach': {
        // Aim for the place behind the prey, and cut the corner when it is far away.
        forwardToRef(prey.rotation, goal).scaleInPlace(-clamp(distance * 0.45, 60, 240));
        goal.addInPlace(prey.position).subtractInPlace(this.position);
        direction.copyFrom(goal);
        speed *= distance > 700 ? 1.35 : 1;
        if (
          distance < 620 &&
          this.facing(prey.position) > 0.8 &&
          world.director.requestAttack(this.id, world.time, world.time + 4.5)
        ) {
          this.enter(world, 'attack');
        }
        break;
      }
      case 'attack': {
        const eta = clamp(distance / ALIEN_WEAPONS.alienNeedle.speed, 0, 1.2);
        direction.copyFrom(toPrey);
        direction.addInPlaceFromFloats(
          prey.velocity.x * eta,
          prey.velocity.y * eta,
          prey.velocity.z * eta,
        );
        // Hang back instead of flying past.
        speed = clamp(prey.velocity.length() + (distance - 260) * 0.6, 90, speed * 1.2);
        this.shoot(world, prey, distance);
        if (distance < 75 || this.stateTime > 4.5) this.enter(world, 'break');
        break;
      }
      case 'break': {
        direction.copyFrom(toPrey).scaleInPlace(-1 / Math.max(distance, 1));
        direction.addInPlace(rightToRef(this.rotation, side).scaleInPlace(this.jink * 1.3));
        direction.addInPlace(upToRef(this.rotation, side).scaleInPlace(0.7));
        speed *= 1.15;
        if (this.stateTime > 2.4 || distance > 520) this.enter(world, 'approach');
        break;
      }
      case 'evade': {
        forwardToRef(this.rotation, direction);
        const wave = Math.sin(this.stateTime * 5) * this.jink;
        direction.addInPlace(rightToRef(this.rotation, side).scaleInPlace(wave * 1.4));
        direction.addInPlace(
          upToRef(this.rotation, side).scaleInPlace(Math.cos(this.stateTime * 3.7) * 1.1),
        );
        speed *= 1.35;
        if (this.stateTime > 1.9) this.enter(world, 'approach');
        break;
      }
    }
    this.fly(world, direction, speed, dt);
  }

  private enter(world: World, state: State): void {
    if (this.state === 'attack') world.director.endAttack(this.id);
    this.state = state;
    this.stateTime = 0;
    this.jink = world.rng.chance(0.5) ? 1 : -1;
  }

  private shoot(world: World, prey: Entity, distance: number): void {
    if (this.facing(prey.position) < 0.965 || distance > 560) return;
    if (this.missileCooldown <= 0 && distance > 220) {
      this.missileCooldown = world.rng.range(9, 14);
      this.fireAt(world, ALIEN_WEAPONS.alienMissile, BELLY, prey, 0.02);
    }
    if (this.cooldown > 0) return;
    this.burst = this.burst > 0 ? this.burst - 1 : 5;
    this.cooldown = this.burst === 0 ? world.rng.range(0.55, 0.95) : 0.1;
    const left = this.burst % 2 === 0;
    if (this.parts.stateOf(left ? 'wing_l' : 'wing_r') === PartState.Broken) return;
    this.fireAt(world, ALIEN_WEAPONS.alienNeedle, left ? GUN_L : GUN_R, prey, 0.016);
  }

  private applyDamageToFlight(dt: number): void {
    const wings = this.parts.countBroken(WINGS);
    this.flight.turnRate = 1.75 * (1 - 0.3 * wings);
    if (wings > 0) this.velocity.y -= 6 * wings * dt;
    this.flight.speed = this.parts.stateOf('engine') === PartState.Broken ? 130 : 235;
  }
}

const WINGS = ['wing_l', 'wing_r'] as const;
const GUN_L = new Vector3(-3.4, -0.4, 3.4);
const GUN_R = new Vector3(3.4, -0.4, 3.4);
const BELLY = new Vector3(0, -1.6, 1);
const toPrey = new Vector3();
const goal = new Vector3();
const direction = new Vector3();
const side = new Vector3();
