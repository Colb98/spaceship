import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { announceBlast } from './enemies/attacks';
import { Leech } from './enemies/Leech';
import { sphere } from './enemies/shapes';
import { Entity } from './Entity';
import type { Hazard } from './Hazard';
import { clamp, damp } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

/** Below this the ship is as cold as the wrecks around it. */
export const COLD = 0.3;
/** Whoever comes this close is noticed, however cold the ship is. */
const TOUCH_RANGE = 105;
/** Metres at which a leech smells a ship at full heat, and a burning reactor. */
const SMELL_RANGE = 820;
const REACTOR_RANGE = 1500;

/** How hot the ship runs: the swarm of 6-3 goes by smell, not by sight. */
export class HeatTrace implements Hazard {
  readonly kind = 'heatTrace';
  isActive = true;
  /** 0 to 1. */
  heat = 0;
  /** Leeches that are after the ship right now. */
  hunters = 0;

  static of(world: World): HeatTrace | null {
    return world.hazards.find((hazard) => hazard instanceof HeatTrace) ?? null;
  }

  get isCold(): boolean {
    return this.heat < COLD;
  }

  /** Metres from which the ship can be smelled now. */
  get reach(): number {
    return this.isCold ? TOUCH_RANGE : SMELL_RANGE * clamp((this.heat - 0.2) * 1.6, 0.15, 1);
  }

  step(world: World, dt: number): void {
    const { player } = world;
    if (!player) return;
    const { flight } = player;
    const engine = flight.isBoosting ? 1 : flight.throttle * 0.85;
    const guns = player.heat > 0.02 ? 0.35 : 0;
    const wanted = clamp(engine + guns, 0, 1);
    // Heats up at once, and cools down slowly.
    this.heat = damp(this.heat, wanted, wanted > this.heat ? 0.35 : 1.1, dt);
    this.hunters = world.entities.filter(
      (entity) => entity instanceof SwarmLeech && entity.isAlive && entity.isHunting,
    ).length;
  }
}

/** A leech that sleeps in the cold and wakes up when something hot comes by. */
export class SwarmLeech extends Leech {
  isHunting = false;
  private readonly bed: Vector3;
  private readonly orbit: number;
  private readonly tilt: number;

  constructor(bed: Vector3, seed: number) {
    super();
    this.bed = bed.clone();
    this.orbit = 45 + (seed % 5) * 17;
    this.tilt = seed * 1.7;
    this.scrap = 2;
    this.place(0);
  }

  protected override findPrey(world: World): Entity | null {
    for (const entity of world.entities) {
      if (!(entity instanceof ReactorWreck) || !entity.isBurning) continue;
      if (Vector3.Distance(entity.position, this.position) > REACTOR_RANGE) continue;
      this.isHunting = false;
      return entity;
    }
    const { player } = world;
    if (!player?.isAlive) return null;
    const trace = HeatTrace.of(world);
    const gap = Vector3.Distance(player.position, this.position);
    // Once it hangs on to a trail it loses it only when the ship is cold and far enough.
    const reach = (trace?.reach ?? SMELL_RANGE) * (this.isHunting ? 1.7 : 1);
    this.isHunting = gap < reach;
    return this.isHunting ? player : null;
  }

  protected override think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    if (prey instanceof ReactorWreck) {
      // Dances around the fire.
      prey.position.subtractToRef(this.position, course);
      const gap = Math.max(course.length(), 1);
      const turn = Vector3.Cross(course, Vector3.UpReadOnly).normalize();
      course.scaleInPlace((gap - 55) / gap).addInPlace(turn.scaleInPlace(80));
      this.fly(world, course, gap > 200 ? 300 : 130, dt);
      return;
    }
    if (prey) {
      super.think(world, dt);
      return;
    }
    this.place(world.time * 0.16);
    course.copyFrom(place).subtractInPlace(this.position);
    const gap = course.length();
    if (gap > 60) this.fly(world, course, 150, dt);
    else {
      this.velocity.copyFrom(course).scaleInPlace(0.8);
      Quaternion.RotationYawPitchRollToRef(world.time * 0.2 + this.tilt, 0.4, 0, this.rotation);
    }
  }

  /** Slow circles around the place where it sleeps. */
  private place(turn: number): void {
    const a = turn + this.tilt;
    place.set(Math.cos(a), Math.sin(a * 0.7) * 0.6, Math.sin(a)).scaleInPlace(this.orbit);
    place.addInPlace(this.bed);
  }

  /** Puts it to bed at the start of the mission. */
  settle(): this {
    this.teleport(place.copyFrom(this.bed).addInPlaceFromFloats(this.orbit, 0, 0));
    return this;
  }
}

const BURN_SECONDS = 13;
const BLAST = { damage: 62, warning: 1.5, radius: 175 } as const;

/** The reactor of a wreck. Shot at, it burns like a torch, draws the swarm, and blows up. */
export class ReactorWreck extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1e6, isVital: true, armour: 0.5 }]);
  readonly shapes = [sphere('hull', [0, 0, 0], 16)];
  readonly boundingRadius = 18;
  /** Seconds it still burns, 0 while it is cold. */
  burnLeft = 0;
  private hasBlown = false;

  constructor(position: Vector3) {
    super('prop_reactor', 'neutral');
    this.position.copyFrom(position);
  }

  get isBurning(): boolean {
    return this.burnLeft > 0;
  }

  override onDamaged(_damage: unknown, world: World): void {
    if (this.isBurning || this.hasBlown) return;
    this.burnLeft = BURN_SECONDS;
    world.events.emit('blast', {
      position: this.position.clone(),
      radius: 40,
      damage: 'explosive',
    });
  }

  step(world: World, dt: number): void {
    if (!this.isBurning) return;
    this.burnLeft -= dt;
    if (this.burnLeft > BLAST.warning || this.hasBlown) return;
    this.hasBlown = true;
    const attack = { owner: this, kind: 'explosive', ...BLAST } as const;
    announceBlast(world, attack, this.position, BLAST.radius, () => {
      world.destroy(this);
    });
  }
}

const place = new Vector3();
const course = new Vector3();
