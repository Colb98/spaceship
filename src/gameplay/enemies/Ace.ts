import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '../collision';
import { Entity } from '../Entity';
import { clamp, dampFactor, forwardToRef, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { spawnDrones } from './Drone';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

/** What an Ace can do besides flying and shooting: the abilities of the player, turned round. */
export type AceTrick = 'emp' | 'decoy' | 'shieldBurst' | 'escorts' | 'overdrive';

export interface AceBrief {
  /** An EMP that breaks missile locks comes with every Ace. */
  tricks?: readonly AceTrick[];
  /** Factor on the toughness of hull and shield. */
  toughness?: number;
}

const DODGE_SECONDS = 0.45;
/** Below this pace of time a roll is too slow to save anybody. */
const DODGE_PACE = 0.72;
const EMP = { damage: 8, warning: 1.5, radius: 280, seconds: 2.6 } as const;
const LANCE = { damage: 46, warning: 1.2 } as const;
const OVERDRIVE_SECONDS = 5;
/** Seconds between two uses of a trick, and before the first one. */
const TRICKS: Readonly<Record<AceTrick, readonly [first: number, every: number]>> = {
  emp: [7, 17],
  decoy: [5, 15],
  shieldBurst: [0, 24],
  escorts: [3, 58],
  overdrive: [9, 19],
};
/** An Ace that only watches keeps this far away. */
const WATCH_DISTANCE = 1050;

const SHAPES: readonly ColliderShape[] = [
  capsule('hull', [0, 0, -4], [0, 0, 6], 2),
  capsule('wing_l', [-2, 0, -1], [-7.5, 0, -3], 1.1),
  capsule('wing_r', [2, 0, -1], [7.5, 0, -3], 1.1),
  sphere('engine', [0, 0, -6], 1.8),
];

/** False image of an Ace that flies on where he turned away. One good burst wipes it out. */
export class AceDecoy extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 48, isVital: true }]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 9;

  constructor(private left = 6.5) {
    super('alien_ace', 'alien');
  }

  step(world: World, dt: number): void {
    this.velocity.scaleInPlace(1 - dampFactor(9, dt));
    this.position.addInPlace(this.velocity.scaleToRef(dt, side));
    this.left -= dt;
    if (this.left <= 0) world.vanish(this);
  }
}

/**
 * Chapter 10. An equal: it rolls out of the way of shots, breaks locks, has a shield and one or
 * two abilities of its own. In open space that makes it hard to hit. Next to a gravity well time
 * runs too slowly for its reflexes, so the answer is to lead it past one.
 */
export class Ace extends EnemyShip {
  readonly parts: PartModel;
  readonly shapes = SHAPES;
  readonly boundingRadius = 9;
  override scrap = 26;
  override readonly stunFactor = 0.5;
  protected readonly flight = { speed: 250, turnRate: 1.95, thrustResponse: 0.5 };
  /** Circles far away and takes no part in the fight. Nobody can hit it meanwhile. */
  isWatching = false;
  /** Destroyed while time ran slowly around it. */
  fellInSlowTime = false;

  private readonly tricks: readonly AceTrick[];
  private readonly clocks = new Map<AceTrick, number>();
  private dodgeTime = 0;
  private dodgeClock = 0;
  private dodgeSide = 1;
  private lockBreaker = 9;
  private lanceClock = 5;
  private shotClock = 0;
  private overdrive = 0;
  /** Seconds left of the speed it won at a well. */
  private flung = 0;
  private pass = 0;

  constructor({ tricks = [], toughness = 1 }: AceBrief = {}) {
    super('alien_ace');
    this.tricks = tricks;
    for (const trick of tricks) this.clocks.set(trick, TRICKS[trick][0]);
    this.parts = new PartModel(
      [
        { id: 'hull', toughness: 320 * toughness, isVital: true },
        { id: 'wing_l', toughness: 120 * toughness },
        { id: 'wing_r', toughness: 120 * toughness },
        { id: 'engine', toughness: 120 * toughness },
      ],
      { capacity: 140 * toughness, rechargeDelay: 8, rechargePerSecond: 11 * toughness },
    );
  }

  get isOverdriven(): boolean {
    return this.overdrive > 0;
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    this.fellInSlowTime = world.paceAt(this.position) < DODGE_PACE;
  }

  override onDamaged(_damage: unknown, world: World): void {
    // The shield gave way: that is what the burst was saved for.
    if (this.parts.isShieldUp || !this.isReady('shieldBurst')) return;
    this.use(world, 'shieldBurst');
    this.parts.shield = (this.parts.shieldSpec?.capacity ?? 0) * 1.2;
    world.events.emit('shieldChanged', {
      entityId: this.id,
      isUp: true,
      position: this.position.clone(),
    });
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    this.pass += dt;
    if (this.isWatching) {
      this.watch(world, prey.position, dt);
      return;
    }
    const pace = world.paceAt(this.position);
    if (pace < DODGE_PACE) this.flung = 2.4;
    else this.flung = Math.max(0, this.flung - dt);
    this.overdrive = Math.max(0, this.overdrive - dt);
    this.dodge(world, pace, dt);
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
    const boost = (this.flung > 0 ? 1.35 : 1) * (this.isOverdriven ? 1.2 : 1);
    this.fly(world, course, wanted * boost * (1 - broken * 0.14), dt);

    this.shotClock -= dt;
    if (this.shotClock <= 0 && distance < 640 && this.facing(prey.position) > 0.97) {
      // Short bursts with a breath in between, unless the guns run past their limit.
      const isResting = Math.floor(world.time * 1.25) % 2 === 0 && !this.isOverdriven;
      this.shotClock = isResting ? 0.6 : 0.12;
      const muzzle = this.dodgeSide > 0 ? GUN_R : GUN_L;
      this.fireAt(world, ALIEN_WEAPONS.alienNeedle, muzzle, prey, 0.012);
    }
    this.breakLocks(world, distance, dt);
    this.useTricks(world, distance, dt);
    this.fireLance(world, prey.position, distance, dt);
  }

  /** Rounds the arena in a wide circle, wing down, as if to judge the duel. */
  private watch(world: World, center: Vector3, dt: number): void {
    center.subtractToRef(this.position, course);
    const distance = Math.max(course.length(), 1);
    Vector3.CrossToRef(Vector3.UpReadOnly, course, side);
    course.scaleInPlace(clamp((distance - WATCH_DISTANCE) / 300, -1, 1) / distance);
    course.addInPlace(side.normalize());
    this.fly(world, course, this.flight.speed * 0.8, dt);
  }

  private isReady(trick: AceTrick): boolean {
    return (this.clocks.get(trick) ?? Infinity) <= 0;
  }

  private use(world: World, trick: AceTrick): void {
    this.clocks.set(trick, TRICKS[trick][1] * world.director.pause);
    world.events.emit('abilityUsed', {
      entityId: this.id,
      ability: trick === 'escorts' ? 'escortDrone' : trick,
      position: this.position.clone(),
    });
  }

  private dodge(world: World, pace: number, dt: number): void {
    this.dodgeClock -= dt;
    this.dodgeTime = Math.max(0, this.dodgeTime - dt);
    const isFastEnough = pace > DODGE_PACE;
    this.isUntouchable = isFastEnough && this.dodgeTime > DODGE_SECONDS * 0.35;
    if (this.dodgeTime > 0) {
      rightToRef(this.rotation, side).scaleInPlace(this.dodgeSide * 170 * dt);
      this.position.addInPlace(side);
      return;
    }
    if (this.dodgeClock > 0 || !isFastEnough) return;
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
    if (this.isReady('decoy')) this.dropDecoys(world);
  }

  private breakLocks(world: World, distance: number, dt: number): void {
    this.lockBreaker -= dt;
    const { player } = world;
    if (this.lockBreaker > 0 || !player || distance > 480) return;
    if (player.targeting.lockProgress < 1 || player.targetId !== this.id) return;
    this.lockBreaker = 16;
    player.targeting.lockProgress = 0;
    for (const shot of world.projectiles.pool) {
      if (shot.isActive && shot.faction === 'player' && shot.weapon.homing > 0) shot.targetId = 0;
    }
    const position = this.position.clone();
    world.events.emit('abilityUsed', { entityId: this.id, ability: 'emp', position });
  }

  private useTricks(world: World, distance: number, dt: number): void {
    for (const trick of this.tricks) {
      const left = (this.clocks.get(trick) ?? 0) - dt;
      this.clocks.set(trick, left);
      if (left > 0) continue;
      if (trick === 'emp' && distance < EMP.radius * 0.8) this.chargeEmp(world);
      else if (trick === 'escorts' && distance < 900) {
        this.use(world, trick);
        spawnDrones(world, 3, this.position);
      } else if (trick === 'overdrive' && distance < 700) {
        this.use(world, trick);
        this.overdrive = OVERDRIVE_SECONDS;
      }
    }
  }

  /** The pulse of the player, with a red warning: out of the ball, or lose shield and radar. */
  private chargeEmp(world: World): void {
    this.use(world, 'emp');
    const shape = {
      kind: 'sphere' as const,
      center: this.position.clone(),
      radius: EMP.radius,
    };
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(EMP.warning),
      lockBefore: 0.9,
      onTrack: () => {
        shape.center.copyFrom(this.position);
      },
      onLand: () => {
        const { player } = world;
        world.strike(shape, EMP.damage, 'electric', this.faction, this.id);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: EMP.radius,
          damage: 'electric',
        });
        if (!player?.isAlive || player.isUntouchable || player.docking) return;
        if (Vector3.Distance(player.position, shape.center) < EMP.radius) {
          player.disrupt(world, EMP.seconds);
        }
      },
    });
  }

  private dropDecoys(world: World): void {
    this.use(world, 'decoy');
    for (const turn of [-1, 1]) {
      const decoy = new AceDecoy();
      decoy.position.copyFrom(this.position);
      decoy.rotation.copyFrom(this.rotation);
      forwardToRef(this.rotation, decoy.velocity).scaleInPlace(210);
      decoy.velocity.addInPlace(rightToRef(this.rotation, side).scaleInPlace(turn * 90));
      world.spawn(decoy);
    }
  }

  private fireLance(world: World, prey: Vector3, distance: number, dt: number): void {
    this.lanceClock -= dt;
    if (this.lanceClock > 0 || distance > 900) return;
    this.lanceClock = world.rng.range(7, 10) * world.director.pause;
    announceBeam(
      world,
      { owner: this, damage: LANCE.damage, kind: 'rift', warning: LANCE.warning },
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
