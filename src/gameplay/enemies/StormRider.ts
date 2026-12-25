import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Damage } from '../Entity';
import type { StormCloud } from '../hazards/Storm';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { Stormcaller } from './Stormcaller';

/** Charge that one of them feeds into a cloud, per second. */
const RITUAL_GAIN = 0.05;
const RITUAL_ORBIT = 240;
const GUARD_ORBIT = 300;
/** Seconds it fights back after being disturbed, before it returns to its cloud. */
const DISTURBED_SECONDS = 11;
const DISTURBING_DAMAGE = 26;
const FLIGHT_SPEED = 330;
const ARC_REACH = 950;
const HUNT_REACH = 290;
/** Radians per second. */
const HUNT_TURN = 0.4;

export interface RiderBrief {
  /** Factor on what it can take. */
  toughness?: number;
  /** Cloud that it charges until somebody stops it. */
  cloud?: StormCloud | null;
}

/**
 * A Stormcaller that works with the weather. In front of a cloud it charges it up; left alone
 * by the loss of its partner it runs to the next pair and makes a third there.
 */
export class StormRider extends Stormcaller {
  override readonly parts: PartModel;
  cloud: StormCloud | null;
  /** Where it runs to when its partner is gone. */
  refuge: Vector3 | null = null;
  private anger = 0;
  private strain = 0;
  private angle = 0;
  private arcPause = 2.5;
  private boltPause = 1;
  /** Found a new partner after it had lost its own. */
  hasJoined = false;
  /** Circles this place and lets others be until it is told to fight. */
  guards: Vector3 | null = null;

  constructor(
    private readonly flank: 1 | -1,
    { toughness = 1, cloud = null }: RiderBrief = {},
  ) {
    super(flank);
    this.cloud = cloud;
    this.angle = flank > 0 ? 0 : Math.PI;
    this.parts = new PartModel([
      { id: 'hull', toughness: 190 * toughness, isVital: true },
      { id: 'coil', toughness: 70 * toughness, overflow: 0.7 },
    ]);
  }

  /** True while it feeds its cloud: the moment to stop it. */
  get isCharging(): boolean {
    return this.cloud !== null && this.anger <= 0 && this.stunned <= 0;
  }

  /** Alone and on its way to others. */
  get isRunning(): boolean {
    return this.refuge !== null && this.partner?.isAlive !== true;
  }

  override onDamaged(damage: Damage): void {
    this.strain += damage.amount;
    if (this.strain < DISTURBING_DAMAGE) return;
    this.strain = 0;
    this.anger = DISTURBED_SECONDS;
  }

  protected override think(world: World, dt: number): void {
    this.anger = Math.max(0, this.anger - dt);
    this.priority = this.isCharging ? 700 : this.isRunning ? 500 : 0;
    if (this.isRunning && this.refuge) {
      this.runTo(world, this.refuge, dt);
      return;
    }
    if (this.guards && this.anger <= 0) {
      this.circle(world, this.guards, GUARD_ORBIT, dt);
      return;
    }
    if (this.cloud && this.anger <= 0) {
      this.chargeCloud(world, this.cloud, dt);
      return;
    }
    this.hunt(world, dt);
  }

  /**
   * The two circle the prey on opposite sides. The circle turns at its own pace and not with the
   * nose of the prey, so whoever turns towards one of them can catch it.
   */
  private hunt(world: World, dt: number): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    this.angle += HUNT_TURN * dt;
    // The lone third takes the gap between the others.
    const angle = this.angle + (this.hasJoined ? Math.PI / 2 : 0);
    course.set(
      Math.cos(angle) * HUNT_REACH,
      Math.sin(this.angle * 1.7) * 120 * this.flank,
      Math.sin(angle) * HUNT_REACH,
    );
    course.addInPlace(prey.position).addInPlace(prey.velocity).subtractInPlace(this.position);
    const speed = Math.min(this.flight.speed * 1.5, course.length() * 0.9 + 60);
    this.fly(world, course, speed, dt);

    this.boltPause -= dt;
    if (this.boltPause <= 0 && Vector3.Distance(prey.position, this.position) < 640) {
      this.boltPause = world.rng.range(0.7, 1.2);
      this.fireAt(world, ALIEN_WEAPONS.stormBolt, COIL, prey, 0.03);
    }
    if (this.flank > 0 || this.hasJoined) this.stretchArc(world, dt);
  }

  private runTo(world: World, refuge: Vector3, dt: number): void {
    refuge.subtractToRef(this.position, course);
    if (course.length() > 420) {
      this.fly(world, course, FLIGHT_SPEED, dt);
      return;
    }
    // Arrived: it takes the nearest of its kind for a new partner.
    this.refuge = null;
    let nearest: StormRider | null = null;
    let best = Infinity;
    for (const other of world.entities) {
      if (other === this || !(other instanceof StormRider) || !other.isAlive) continue;
      const gap = Vector3.Distance(other.position, this.position);
      if (gap >= best) continue;
      best = gap;
      nearest = other;
    }
    this.partner = nearest;
    this.hasJoined = nearest !== null;
  }

  /** Flies a circle around a place. Returns how far it is from its spot on it. */
  private circle(world: World, center: Vector3, radius: number, dt: number): number {
    this.angle += (130 / radius) * dt;
    course.set(
      center.x + Math.cos(this.angle) * radius - this.position.x,
      center.y + this.flank * 40 - this.position.y,
      center.z + Math.sin(this.angle) * radius - this.position.z,
    );
    const distance = course.length();
    this.fly(world, course, Math.min(this.flight.speed * 1.5, distance * 0.8 + 70), dt);
    return distance;
  }

  private chargeCloud(world: World, cloud: StormCloud, dt: number): void {
    const distance = this.circle(world, cloud.position, RITUAL_ORBIT, dt);
    if (distance < 260 && !cloud.isStriking) {
      cloud.charge = Math.min(1, cloud.charge + RITUAL_GAIN * dt);
    }
  }

  /** Lightning between two of them, for as long as both have their coils. */
  private stretchArc(world: World, dt: number): void {
    const { partner } = this;
    this.arcPause -= dt;
    if (this.arcPause > 0 || !partner?.isAlive) return;
    if (this.parts.countBroken(['coil']) || partner.parts.countBroken(['coil'])) return;
    const span = partner.position.subtract(this.position);
    if (span.length() > ARC_REACH) return;
    this.arcPause = world.rng.range(5, 7) * world.director.pause;
    announceBeam(
      world,
      { owner: this, damage: 44, kind: 'electric', warning: 1.4 },
      {
        kind: 'beam',
        origin: this.position.clone(),
        direction: span.normalizeToNew(),
        length: span.length(),
        radius: 10,
      },
      {
        lockBefore: 0.5,
        seconds: 0.5,
        track: (shape) => {
          shape.origin.copyFrom(this.position);
          partner.position.subtractToRef(this.position, shape.direction);
          shape.length = shape.direction.length();
          shape.direction.normalize();
        },
      },
    );
  }
}

/** Two of them, bound to each other. */
export function createRiderPair(brief: RiderBrief = {}): [StormRider, StormRider] {
  const pair: [StormRider, StormRider] = [new StormRider(1, brief), new StormRider(-1, brief)];
  pair[0].partner = pair[1];
  pair[1].partner = pair[0];
  return pair;
}

const COIL = new Vector3(0, 4.6, 0);
const course = new Vector3();
