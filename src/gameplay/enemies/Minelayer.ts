import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { DamageKind } from '@/contracts/surfaces';

import { Entity } from '../Entity';
import { dampFactor, forwardToRef, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBlast } from './attacks';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

/** Floating mine: goes off after a red warning when something comes near, or when shot. */
export class Mine extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 10, isVital: true }]);
  readonly shapes = [sphere('hull', [0, 0, 0], 3.4)];
  readonly boundingRadius = 3.6;
  private isArmed = false;
  private age = 0;

  constructor(
    private readonly damage = 46,
    private readonly radius = 52,
    private readonly damageKind: DamageKind = 'corrosive',
    private readonly life = 45,
  ) {
    super('alien_mine', 'alien');
  }

  step(world: World, dt: number): void {
    this.age += dt;
    this.velocity.scaleInPlace(1 - dampFactor(0.8, dt));
    this.position.addInPlace(this.velocity.scaleToRef(dt, course));
    if (this.age > this.life && !this.isArmed) world.destroy(this);
    const { player } = world;
    if (this.isArmed || this.age < 1 || !player?.isAlive) return;
    if (Vector3.Distance(player.position, this.position) > this.radius * 1.5) return;
    this.isArmed = true;
    const attack = {
      owner: this,
      damage: this.damage,
      kind: this.damageKind,
      warning: 0.95,
    };
    announceBlast(world, attack, this.position, this.radius, () => {
      world.destroy(this);
    });
  }
}

/** Chapter 4. Keeps out of the way and closes it behind itself with mines. */
export class Minelayer extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 240, isVital: true },
    { id: 'sac', toughness: 90, overflow: 1 },
  ]);
  readonly shapes = [capsule('hull', [0, 0, -7], [0, 0, 8], 3.6), sphere('sac', [0, 0, -10], 4)];
  readonly boundingRadius = 14.5;
  override scrap = 12;
  protected readonly flight = { speed: 175, turnRate: 1, thrustResponse: 0.8 };
  private layClock = 2;
  private spitClock = 1;
  private weave = 0;

  constructor() {
    super('alien_minelayer');
    this.surface = 'flesh';
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    this.weave += dt;
    if (!prey) return;
    // Cross in front of the prey, never towards it.
    forwardToRef(prey.rotation, course).scaleInPlace(520).addInPlace(prey.position);
    rightToRef(prey.rotation, side).scaleInPlace(Math.sin(this.weave * 0.5) * 460);
    course.addInPlace(side).subtractInPlace(this.position);
    this.fly(world, course, this.flight.speed, dt);

    this.layClock -= dt;
    if (this.layClock <= 0 && !this.parts.countBroken(['sac'])) {
      this.layClock = 1.5 * world.director.pause;
      const mine = new Mine();
      mine.surface = 'flesh';
      forwardToRef(this.rotation, side).scaleInPlace(-16);
      mine.position.copyFrom(this.position).addInPlace(side);
      mine.velocity.copyFrom(this.velocity).scaleInPlace(0.15);
      world.spawn(mine);
    }
    this.spitClock -= dt;
    if (this.spitClock <= 0 && Vector3.Distance(prey.position, this.position) < 700) {
      this.spitClock = 1.1;
      this.fireAt(world, ALIEN_WEAPONS.spore, SAC, prey, 0.05);
    }
  }
}

const SAC = new Vector3(0, 0, -12);
const course = new Vector3();
const side = new Vector3();
