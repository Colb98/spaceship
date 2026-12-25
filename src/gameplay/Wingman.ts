import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { leadPointToRef } from './ballistics';
import { capsule } from './enemies/shapes';
import { Entity } from './Entity';
import { clamp, dampFactor, forwardToRef, lookRotationToRef, rightToRef } from './mathUtils';
import { PartModel } from './PartModel';
import { turnTowards } from './steering';
import { PLAYER_WEAPONS } from './weapons';
import type { WeaponDef } from './weapons';
import type { World } from './World';

const GUN: WeaponDef = { ...PLAYER_WEAPONS.pulseCannon, id: 'pulseCannon', damage: 3.2 };
const TURN_RATE = 1.7;
const SPEED = 210;
const RANGE = 1050;

/** What a friend is doing right now. */
export type WingmanOrder =
  { kind: 'form'; place: () => Vector3 } | { kind: 'attack'; target: () => Entity | null };

/**
 * A pilot who answered the call: flies a real ship, keeps the enemy busy and never steals the
 * show. A friend whose ship has had enough turns home instead of dying.
 */
export class Wingman extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 900, isVital: true }]);
  readonly shapes = [
    capsule('hull', [0, 0, -5], [0, 0, 5], 2.2),
    capsule('hull', [-6, 0, -2], [6, 0, -2], 1.2),
  ];
  readonly boundingRadius = 9;
  order: WingmanOrder | null = null;
  /** Had to leave the fight. */
  isLeaving = false;
  private weave: number;
  private shotClock: number;
  private burst = 0;

  constructor(kind: 'player_interceptor' | 'player_gunship' | 'player_vanguard', index = 0) {
    super(kind, 'player');
    this.weave = index * 2.1;
    this.shotClock = 0.5 + index * 0.4;
  }

  override onDamaged(_damage: unknown, world: World): void {
    if (this.parts.conditionOf('hull') > 0.25 || this.isLeaving) return;
    this.isLeaving = true;
    this.isUntouchable = true;
    const position = this.position.clone();
    world.events.emit('blast', { position, radius: 12, damage: 'explosive' });
  }

  step(world: World, dt: number): void {
    this.weave += dt;
    this.shotClock -= dt;
    let speed = SPEED;
    if (this.isLeaving) {
      // Home is where the player came from: away from the black hole.
      course.set(this.position.x * 0.2, 500, -4000).subtractInPlace(this.position);
      speed = 320;
      if (this.position.z < -3400) world.vanish(this);
    } else if (this.order?.kind === 'attack') {
      speed = this.attack(world, this.order.target());
    } else if (this.order) {
      this.order.place().subtractToRef(this.position, course);
      speed = clamp(course.length() * 0.9, 20, 380);
    } else forwardToRef(this.rotation, course);
    this.keepClear(world);
    if (course.lengthSquared() > 1e-4) turnTowards(this.rotation, course, TURN_RATE, dt);
    forwardToRef(this.rotation, nose).scaleInPlace(speed);
    Vector3.LerpToRef(this.velocity, nose, dampFactor(0.5, dt), this.velocity);
    this.position.addInPlaceFromFloats(
      this.velocity.x * dt,
      this.velocity.y * dt,
      this.velocity.z * dt,
    );
  }

  /** Long attack runs with a wide turn after each: easy to read from a distance. */
  private attack(world: World, target: Entity | null): number {
    if (!target?.isAlive) {
      forwardToRef(this.rotation, course);
      return SPEED * 0.8;
    }
    target.position.subtractToRef(this.position, course);
    const distance = Math.max(1, course.length());
    const keep = target.boundingRadius + 260;
    const isRunning = Math.sin(this.weave * 0.45) > -0.25 && distance > keep;
    if (!isRunning) {
      rightToRef(this.rotation, side).scaleInPlace(distance * 0.9);
      course.scaleInPlace(distance > keep * 2.4 ? 1 : -0.8).addInPlace(side);
      return SPEED * 1.25;
    }
    if (this.shotClock <= 0 && distance < RANGE + target.boundingRadius) {
      this.fire(world, target);
    }
    return SPEED;
  }

  private fire(world: World, target: Entity): void {
    if (!leadPointToRef(this.position, GUN.speed, target.position, target.velocity, aim)) return;
    aim.subtractInPlace(this.position).normalize();
    if (Vector3.Dot(aim, forwardToRef(this.rotation, nose)) < 0.96) return;
    this.burst = this.burst > 0 ? this.burst - 1 : 7;
    this.shotClock = this.burst === 0 ? 1.1 : 0.12;
    aim.addInPlaceFromFloats(
      world.rng.gaussian() * 0.012,
      world.rng.gaussian() * 0.012,
      world.rng.gaussian() * 0.012,
    );
    const from = this.position.add(rightToRef(this.rotation, side).scaleInPlace(this.gunSide));
    const velocity = aim.normalize().scale(GUN.speed);
    world.projectiles.fire(GUN, 'player', this.id, from, velocity, GUN.damage);
    world.events.emit('shotFired', {
      shooterId: this.id,
      faction: 'player',
      weapon: GUN.id,
      position: from,
      direction: aim.clone(),
    });
  }

  private get gunSide(): number {
    return this.burst % 2 === 0 ? 3.9 : -3.9;
  }

  /** Out of the way of rocks, hulls and above all of the player. */
  private keepClear(world: World): void {
    course.normalize();
    for (const rock of world.obstacles.near(this.position, 220)) {
      this.pushFrom(rock.position, rock.radius + 60);
    }
    for (const other of world.entities) {
      if (other === this || !other.isAlive) continue;
      this.pushFrom(other.position, other.boundingRadius + (other === world.player ? 55 : 30));
    }
  }

  private pushFrom(center: Vector3, reach: number): void {
    this.position.subtractToRef(center, side);
    const distance = side.length();
    if (distance > reach * 1.5 || distance < 1) return;
    course.addInPlace(side.scaleInPlace((2.2 * (1.5 - distance / reach)) / distance));
  }
}

/** Puts a friend into space, looking along a direction. */
export function sendWingman(world: World, pilot: Wingman, at: Vector3, ahead: Vector3): Wingman {
  pilot.position.copyFrom(at);
  lookRotationToRef(ahead.normalizeToNew(), Vector3.UpReadOnly, pilot.rotation);
  forwardToRef(pilot.rotation, pilot.velocity).scaleInPlace(SPEED);
  return world.spawn(pilot);
}

const course = new Vector3();
const nose = new Vector3();
const side = new Vector3();
const aim = new Vector3();
