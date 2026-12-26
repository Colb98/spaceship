import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { leadPointToRef } from './ballistics';
import type { ColliderShape } from './collision';
import { box, capsule, sphere } from './enemies/shapes';
import { Entity } from './Entity';
import { PulsarBeam } from './hazards/PulsarBeam';
import { damp, dampFactor, forwardToRef, lookRotationToRef, rotateToRef } from './mathUtils';
import { PartModel } from './PartModel';
import { Prop } from './Prop';
import { Station } from './Station';
import { PLAYER_WEAPONS } from './weapons';
import type { WeaponDef } from './weapons';
import type { World } from './World';

/** Collision volumes of a ring that ships fly through, facing along z. */
export function ringShapes(radius: number, thickness: number, count = 12): ColliderShape[] {
  const at = (i: number): readonly [number, number, number] => {
    const angle = (i / count) * 2 * Math.PI;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0];
  };
  return Array.from({ length: count }, (_, i) => capsule('hull', at(i), at(i + 1), thickness));
}

/** Large ring out in the open: the jump gate, the housing of a turbine. */
export class Ring extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1e6, isVital: true, armour: 1 }]);
  readonly shapes: readonly ColliderShape[];
  readonly boundingRadius: number;

  constructor(
    kind: string,
    position: Vector3,
    readonly axis: Vector3,
    readonly radius: number,
    thickness = 5,
  ) {
    super(kind, 'neutral');
    this.shapes = ringShapes(radius, thickness);
    this.boundingRadius = radius + thickness;
    this.position.copyFrom(position);
    lookRotationToRef(axis, Vector3.UpReadOnly, this.rotation);
  }

  step(_world: World, _dt: number): void {
    // It hangs in space.
  }
}

/** Station without power. Its dock opens, and its lights come on, as `power` rises. */
export class AbandonedStation extends Station {
  /** Tasks that are done: 0 dark to 3 alive. The view turns the lights up with it. */
  power = 0;
  private readonly dockPlace: Vector3;

  constructor(position: Vector3, rotation: Quaternion) {
    super('repair', position, rotation);
    this.dockPlace = this.dockPosition.clone();
    // Out of everyone's reach until there is someone to open the door.
    this.dockPosition.set(0, 1e6, 0);
  }

  addPower(): void {
    this.power = Math.min(3, this.power + 1);
    if (this.power >= 3) this.dockPosition.copyFrom(this.dockPlace);
  }
}

/** Places of the wreckage that jams a collector, in its own space. */
const JAMS = [new Vector3(-17, 14, 14), new Vector3(16, -13, 14)] as const;

/**
 * Collector of the station: it lives off the beam of the neutron star. Wreckage jams it; once
 * that is shot off it opens, and every pass of the beam charges it.
 */
export class Collector extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1e6, isVital: true, armour: 1 }]);
  readonly shapes = [
    capsule('hull', [0, -34, 0], [0, 34, 0], 5),
    box('hull', [0, 0, 5], [24, 26, 2]),
  ];
  readonly boundingRadius = 39;
  /** Wreckage that keeps it shut. */
  readonly jams: Prop[] = [];
  /** 0 folded, 1 spread, for the view. */
  openness = 0;
  /** 0 to 1. */
  charge = 0;
  private wasLit = false;

  /** `perPass` is the share of the charge that one pass of the beam brings. */
  constructor(
    position: Vector3,
    star: Vector3,
    private readonly perPass: number,
  ) {
    super('prop_collector', 'neutral');
    this.position.copyFrom(position);
    lookRotationToRef(star, Vector3.UpReadOnly, this.rotation);
  }

  /** Wedges wreckage between its vanes, to be shot off. */
  jam(world: World): readonly Prop[] {
    for (const place of JAMS) {
      const jam = new Prop('prop_clamp', 9, { toughness: 95, damage: 0.25 });
      rotateToRef(place, this.rotation, jam.position).addInPlace(this.position);
      this.jams.push(world.spawn(jam));
    }
    return this.jams;
  }

  get isFree(): boolean {
    return this.jams.every(({ isAlive }) => !isAlive);
  }

  get isCharged(): boolean {
    return this.charge >= 1;
  }

  step(world: World, dt: number): void {
    this.openness = damp(this.openness, this.isFree ? 1 : 0, 0.7, dt);
    const beam = PulsarBeam.of(world);
    const isLit = beam?.secondsUntil(this.position, world.time) === 0;
    if (isLit && !this.wasLit && this.isFree && !this.isCharged) {
      this.charge = Math.min(1, this.charge + this.perPass);
      const position = this.position.clone();
      world.events.emit('blast', { position, radius: 45, damage: 'electric' });
    }
    this.wasLit = isLit;
  }
}

/** Speed from which on a pass moves the wheel, metres per second. */
const WAKE_SPEED = 215;
const SPIN_PER_PASS = 0.41;
/** Share of the spin that the bearings eat per second. */
const FRICTION = 0.006;

/** Dead turbine: a wheel in a ring. The wake of a fast ship kicks it on. */
export class Turbine extends Ring {
  /** 0 to 1, for the view and the goal. */
  spin = 0;
  isRunning = false;
  /** Passes that were too slow to move it. */
  slowPasses = 0;
  /** Turn of the wheel, radians. */
  angle = 0;
  private side = 0;
  /** Seconds in which the wake of the last pass still counts for this one. */
  private calm = 0;

  constructor(position: Vector3, axis: Vector3) {
    super('prop_turbine', position, axis, 62, 6);
  }

  override step(world: World, dt: number): void {
    this.calm = Math.max(0, this.calm - dt);
    if (this.isRunning) this.spin = damp(this.spin, 1, 1, dt);
    else this.spin = Math.max(0, this.spin - FRICTION * dt);
    this.angle += this.spin * 5 * dt;
    const { player } = world;
    if (!player?.isAlive || this.isRunning) return;
    player.position.subtractToRef(this.position, offset);
    const along = Vector3.Dot(offset, this.axis);
    const side = along > 0 ? 1 : -1;
    const hasCrossed = side !== this.side && this.side !== 0 && Math.abs(along) < 60;
    this.side = side;
    if (!hasCrossed || this.calm > 0) return;
    const across = Math.sqrt(Math.max(0, offset.lengthSquared() - along * along));
    if (across > this.radius) return;
    if (player.velocity.length() < WAKE_SPEED) {
      this.slowPasses++;
      return;
    }
    this.calm = 1;
    this.spin = Math.min(1, this.spin + SPIN_PER_PASS);
    const position = this.position.clone();
    world.events.emit('blast', { position, radius: 40, damage: 'plasma' });
    if (this.spin >= 0.995) this.isRunning = true;
  }
}

const SENTRY_GUN: WeaponDef = { ...PLAYER_WEAPONS.gatlingRail, damage: 5, life: 0.7 };
const SENTRY_RANGE = 900;

/** Old gun of the station. Once it has power it fights on the side of the pilot. */
export class SentryGun extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 900, isVital: true }]);
  readonly shapes = [sphere('hull', [0, 0, 0], 9), capsule('hull', [0, 0, 0], [0, -24, 0], 4)];
  readonly boundingRadius = 27;
  isActive = false;
  private cooldown = 0;
  private lookIn = 0;
  private target: Entity | null = null;

  constructor(position: Vector3) {
    super('prop_sentry', 'player');
    this.position.copyFrom(position);
  }

  step(world: World, dt: number): void {
    if (!this.isActive) return;
    this.cooldown -= dt;
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = 0.4;
      this.target = this.choose(world);
    }
    const { target } = this;
    if (!target?.isAlive) return;
    if (!leadPointToRef(this.position, SENTRY_GUN.speed, target.position, target.velocity, aim)) {
      return;
    }
    aim.subtractInPlace(this.position).normalize();
    lookRotationToRef(aim, Vector3.UpReadOnly, attitude);
    Quaternion.SlerpToRef(this.rotation, attitude, dampFactor(0.18, dt), this.rotation);
    if (this.cooldown > 0 || Vector3.Dot(forwardToRef(this.rotation, offset), aim) < 0.995) return;
    this.cooldown = 0.16;
    rotateToRef(offset.set(0, 0, 14), this.rotation, offset).addInPlace(this.position);
    aim.addInPlaceFromFloats(
      world.rng.gaussian() * 0.012,
      world.rng.gaussian() * 0.012,
      world.rng.gaussian() * 0.012,
    );
    aim.normalize();
    world.projectiles.fire(
      SENTRY_GUN,
      'player',
      this.id,
      offset,
      aim.scaleToRef(SENTRY_GUN.speed, shot),
      SENTRY_GUN.damage,
    );
    world.events.emit('shotFired', {
      shooterId: this.id,
      faction: 'player',
      weapon: SENTRY_GUN.id,
      position: offset.clone(),
      direction: aim.clone(),
    });
  }

  private choose(world: World): Entity | null {
    let nearest = SENTRY_RANGE;
    let best: Entity | null = null;
    for (const entity of world.entities) {
      if (entity.faction !== 'alien' || !entity.isAlive || entity.isUntouchable) continue;
      const gap = Vector3.Distance(entity.position, this.position);
      if (gap >= nearest) continue;
      nearest = gap;
      best = entity;
    }
    return best;
  }
}

const offset = new Vector3();
const aim = new Vector3();
const shot = new Vector3();
const attitude = new Quaternion();
