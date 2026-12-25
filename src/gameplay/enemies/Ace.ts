import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { clamp, forwardToRef, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

const DODGE_SECONDS = 0.45;

/** Chapter 10. An equal: it dodges shots, breaks locks with an EMP and has a shield. */
export class Ace extends EnemyShip {
  readonly parts = new PartModel(
    [
      { id: 'hull', toughness: 320, isVital: true },
      { id: 'wing_l', toughness: 120 },
      { id: 'wing_r', toughness: 120 },
      { id: 'engine', toughness: 120 },
    ],
    { capacity: 140, rechargeDelay: 4, rechargePerSecond: 18 },
  );
  readonly shapes = [
    capsule('hull', [0, 0, -4], [0, 0, 6], 2),
    capsule('wing_l', [-2, 0, -1], [-7.5, 0, -3], 1.1),
    capsule('wing_r', [2, 0, -1], [7.5, 0, -3], 1.1),
    sphere('engine', [0, 0, -6], 1.8),
  ];
  readonly boundingRadius = 9;
  override scrap = 26;
  override readonly stunFactor = 0.5;
  protected readonly flight = { speed: 250, turnRate: 1.95, thrustResponse: 0.5 };
  private dodgeTime = 0;
  private dodgeClock = 0;
  private dodgeSide = 1;
  private empClock = 9;
  private lanceClock = 5;
  private shotClock = 0;
  private pass = 0;

  constructor() {
    super('alien_ace');
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    this.pass += dt;
    this.dodge(world, dt);
    prey.position.subtractToRef(this.position, course);
    const distance = Math.max(course.length(), 1);
    const broken = this.parts.countBroken(['wing_l', 'wing_r', 'engine']);
    const isPressing = Math.sin(this.pass * 0.55) > -0.35;
    if (isPressing) {
      const eta = clamp(distance / ALIEN_WEAPONS.alienNeedle.speed, 0, 1.2);
      course.addInPlace(prey.velocity.scaleToRef(eta, side));
    } else {
      // Loops around to come back on the tail.
      forwardToRef(prey.rotation, side).scaleInPlace(-300);
      course.addInPlace(side).addInPlace(rightToRef(this.rotation, side).scaleInPlace(140));
    }
    const wanted = isPressing
      ? clamp(prey.velocity.length() + (distance - 240) * 0.7, 110, 330)
      : this.flight.speed * 1.3;
    this.fly(world, course, wanted * (1 - broken * 0.14), dt);

    this.shotClock -= dt;
    if (this.shotClock <= 0 && distance < 640 && this.facing(prey.position) > 0.97) {
      this.shotClock = Math.floor(world.time * 1.6) % 3 === 0 ? 0.5 : 0.11;
      this.fireAt(
        world,
        ALIEN_WEAPONS.alienNeedle,
        this.dodgeSide > 0 ? GUN_R : GUN_L,
        prey,
        0.012,
      );
    }
    this.useAbilities(world, prey.position, distance, dt);
  }

  private dodge(world: World, dt: number): void {
    this.dodgeClock -= dt;
    this.dodgeTime = Math.max(0, this.dodgeTime - dt);
    this.isUntouchable = this.dodgeTime > DODGE_SECONDS * 0.35;
    if (this.dodgeTime > 0) {
      rightToRef(this.rotation, side).scaleInPlace(this.dodgeSide * 170 * dt);
      this.position.addInPlace(side);
      return;
    }
    if (this.dodgeClock > 0) return;
    // It sees a shot coming only when it really is coming close.
    const danger = world.projectiles.pool.some(
      (shot) =>
        shot.isActive &&
        shot.faction === 'player' &&
        Vector3.DistanceSquared(shot.position, this.position) < 130 * 130,
    );
    if (!danger || !world.rng.chance(0.06)) return;
    this.dodgeTime = DODGE_SECONDS;
    this.dodgeClock = world.rng.range(1.8, 3);
    this.dodgeSide = world.rng.chance(0.5) ? 1 : -1;
    const direction = rightToRef(this.rotation, new Vector3()).scaleInPlace(this.dodgeSide);
    world.events.emit('dodged', { entityId: this.id, direction });
  }

  private useAbilities(world: World, prey: Vector3, distance: number, dt: number): void {
    this.empClock -= dt;
    this.lanceClock -= dt;
    const { player } = world;
    if (this.empClock <= 0 && player && player.targeting.lockProgress >= 1 && distance < 480) {
      this.empClock = 16;
      player.targeting.lockProgress = 0;
      for (const shot of world.projectiles.pool) {
        if (shot.isActive && shot.faction === 'player' && shot.weapon.homing > 0) shot.targetId = 0;
      }
      world.events.emit('abilityUsed', {
        entityId: this.id,
        ability: 'emp',
        position: this.position.clone(),
      });
    }
    if (this.lanceClock > 0 || distance > 900) return;
    this.lanceClock = world.rng.range(7, 10) * world.director.pause;
    announceBeam(
      world,
      { owner: this, damage: 46, kind: 'rift', warning: 1.2 },
      {
        kind: 'beam',
        origin: this.position.clone(),
        direction: prey.subtract(this.position).normalize(),
        length: 1500,
        radius: 5,
      },
      {
        track: (shape) => {
          shape.origin.copyFrom(this.position);
          forwardToRef(this.rotation, shape.direction);
        },
      },
    );
  }
}

const GUN_L = new Vector3(-4, 0, 3);
const GUN_R = new Vector3(4, 0, 3);
const course = new Vector3();
const side = new Vector3();
