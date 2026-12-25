import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { SHIP_PARTS } from '@/contracts/parts';

import { Emplacement } from '../enemies/Emplacement';
import { EnemyShip } from '../enemies/EnemyShip';
import { EngineTrim } from '../EngineTrim';
import type { Entity } from '../Entity';
import type { Hazard } from '../Hazard';
import { clamp, dampFactor, smoothstep } from '../mathUtils';
import { PlayerShip } from '../PlayerShip';
import type { SlowTime, World } from '../World';

export interface WellPlan {
  position: Vector3;
  /** Radius of the dark core. Nothing that falls in comes out in one piece. */
  core: number;
  /** Distance at which the pull ends. */
  reach: number;
  /** Pull at the core in metres per second squared. A ship at full throttle gets away from 85. */
  strength: number;
  /** Share of its normal speed at which time still passes at the core. 1 leaves it alone. */
  slowest?: number;
  /** Seconds it takes to open. 0 for one that has always been there. */
  opensIn?: number;
}

/** Time runs slow, and dust whirls visibly, out to this share of the way to the reach. */
const SLOW_SHARE = 0.55;
/** A ship is flung when it passes within this share of the way to the reach. */
const SLING_SHARE = 0.42;
/** Metres per second that a perfect pass adds to the speed of the ship. */
export const MAX_SLING = 260;
/** Seconds of a close pass that fill the sling, and in which most of it wears off again. */
const SLING_SECONDS = 1.35;
const SLING_FADE = 3.4;
/** Share of a full sling that has to come out of one well to count as a pass. */
const FULL_PASS = 0.65;
/** Percent of a tank that the scoops of the ship take in during such a pass. */
const SCOOPED_FUEL = 14;
/** Ships larger than this have engines that hold them in place. */
const LARGEST_DRAGGED = 30;
/** Ships of this radius and more are heavy enough to keep a time of their own. */
const TIMELESS_RADIUS = 150;
/** Alien pilots know their wells: they feel only this share of the pull. */
const ALIEN_SHARE = 0.4;
/** A ship that has been flung pushes small ships out of its way within this distance, metres. */
const BOW_WAVE = 280;
const BOW_SPEED = 170;
const BOW_DAMAGE = 30;
const TICK = 0.25;
/** Damage per second inside a core, in ticks far too small to break anything by themselves. */
const CRUSH = 30;
const ALIEN_CRUSH = 46;

/** A knot in space that pulls everything towards it and slows down time around it. */
export class Well {
  readonly position: Vector3;
  core: number;
  readonly reach: number;
  /** Pull at the core once it is open. */
  readonly pull: number;
  readonly slowest: number;
  /** 0 is not there, 1 fully open. */
  openness: number;
  /** Times a ship has stolen speed from it. */
  passes = 0;
  /** Share of a full pass that has been stolen so far. */
  stolen = 0;
  private rate: number;

  constructor(plan: Readonly<WellPlan>) {
    const { position, core, reach, strength, slowest = 0.28, opensIn = 0 } = plan;
    this.position = position.clone();
    this.core = core;
    this.reach = reach;
    this.pull = strength;
    this.slowest = slowest;
    this.openness = opensIn > 0 ? 0 : 1;
    this.rate = opensIn > 0 ? 1 / opensIn : 0;
  }

  /** Pull right now. The view reads it under this name. */
  get strength(): number {
    return this.pull * this.openness;
  }

  /** Radius within which time runs slow. */
  get slowRadius(): number {
    return this.core + (this.reach - this.core) * SLOW_SHARE;
  }

  /** Radius within which a pass flings a ship. */
  get slingRadius(): number {
    return this.core + (this.reach - this.core) * SLING_SHARE;
  }

  /** Closes over some seconds; the field then forgets it. */
  close(seconds: number): void {
    this.rate = -1 / Math.max(seconds, 0.05);
  }

  get isClosed(): boolean {
    return this.rate < 0 && this.openness <= 0;
  }

  step(dt: number): void {
    this.openness = clamp(this.openness + this.rate * dt, 0, 1);
    this.stolen = Math.max(0, this.stolen - 0.12 * dt);
  }

  /** 0 at the reach and beyond, 1 at the core. */
  depthAt(place: Vector3): number {
    const distance = Vector3.Distance(place, this.position);
    return clamp(1 - (distance - this.core) / (this.reach - this.core), 0, 1);
  }

  paceAt(place: Vector3): number {
    if (this.slowest >= 1 || this.openness <= 0) return 1;
    const distance = Vector3.Distance(place, this.position);
    const share = 1 - smoothstep(this.core * 1.3, this.slowRadius, distance);
    return 1 - (1 - this.slowest) * share * this.openness;
  }
}

/**
 * The rule of chapter 10. Wells pull ships and alien shots; deep inside, time runs slowly for
 * everybody but the player. A ship that passes close to a core is flung out faster than its
 * engines could ever make it. There may also be a steady pull towards the black hole.
 */
export class GravityField implements Hazard, SlowTime {
  readonly kind = 'gravityField';
  isActive = true;
  wells: Well[] = [];
  /** Pull that is the same everywhere, metres per second squared. */
  readonly drift = new Vector3();
  /** Speed won from passes, 0 to 1. */
  sling = 0;
  /** How slow time runs around the ship: 0 as usual, 1 as slow as it gets. */
  slowness = 0;
  /** The ship touches a core. */
  isCrushed = false;
  /** Ships that live in normal time wherever they are, because the player has them in tow. */
  readonly keepsPace = new Set<Entity>();
  /** Times the ship stole a good deal of speed from a well. */
  passes = 0;
  /** The well that is flinging the ship right now. */
  private slinger: Well | null = null;
  private tick = 0;

  private constructor(world: World) {
    world.slowTime = this;
    world.hazards.push(this);
  }

  /** The field of a world. There is never more than one. */
  static of(world: World): GravityField {
    const known = world.hazards.find((hazard) => hazard instanceof GravityField);
    return known instanceof GravityField ? known : new GravityField(world);
  }

  open(plan: Readonly<WellPlan>): Well {
    const well = new Well(plan);
    this.wells.push(well);
    return well;
  }

  paceAt(place: Vector3): number {
    let pace = 1;
    for (const well of this.wells) pace = Math.min(pace, well.paceAt(place));
    return pace;
  }

  /** The player always lives in normal time, or nobody could play here. Giants do as well. */
  paceOf(entity: Entity): number {
    if (entity instanceof PlayerShip || this.keepsPace.has(entity)) return 1;
    return entity.boundingRadius >= TIMELESS_RADIUS ? 1 : this.paceAt(entity.position);
  }

  /** The well whose pull is felt most at a place, or null. */
  nearest(place: Vector3): Well | null {
    let best: Well | null = null;
    let deepest = 0;
    for (const well of this.wells) {
      const depth = well.depthAt(place) * well.openness;
      if (depth <= deepest) continue;
      deepest = depth;
      best = well;
    }
    return best;
  }

  /** Acceleration at a place: the wells and the steady pull. */
  pullAtToRef(place: Vector3, out: Vector3): Vector3 {
    out.copyFrom(this.drift);
    for (const well of this.wells) {
      const depth = well.depthAt(place);
      if (depth <= 0) continue;
      well.position.subtractToRef(place, way);
      const distance = way.length();
      if (distance < 1) continue;
      out.addInPlace(way.scaleInPlace((well.strength * depth * depth) / distance));
    }
    return out;
  }

  step(world: World, dt: number): void {
    for (const well of this.wells) well.step(dt);
    if (this.wells.some((well) => well.isClosed)) {
      this.wells = this.wells.filter((well) => !well.isClosed);
    }
    for (const entity of [...world.entities]) {
      if (!entity.isAlive || entity === world.player) continue;
      if (!(entity instanceof EnemyShip) || entity instanceof Emplacement) continue;
      if (entity.boundingRadius > LARGEST_DRAGGED) continue;
      // It falls in its own slow time, and what we see of that is slower still.
      const lived = dt * this.paceOf(entity) ** 2;
      this.pullAtToRef(entity.position, pull).scaleInPlace(ALIEN_SHARE * lived);
      entity.velocity.addInPlace(pull);
      this.steerClear(entity, lived);
      if (this.sling > 0.25 && world.player) this.makeWay(world, entity, world.player, dt);
    }
    for (const shot of world.projectiles.pool) {
      if (!shot.isActive) continue;
      if (this.wells.some((well) => isInCore(well, shot.position))) shot.isActive = false;
      else if (shot.faction === 'alien') {
        shot.velocity.addInPlace(this.pullAtToRef(shot.position, pull).scaleInPlace(dt));
      }
    }
    if (world.player) this.stepPlayer(world.player, dt);
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = TICK;
    this.crush(world);
  }

  private stepPlayer(player: PlayerShip, dt: number): void {
    const isFlying = player.isAlive && !player.docking;
    if (isFlying) {
      player.velocity.addInPlace(this.pullAtToRef(player.position, pull).scaleInPlace(dt));
    }
    this.slowness = isFlying ? clamp((1 - this.paceAt(player.position)) / 0.72, 0, 1) : 0;
    const gain = isFlying ? this.slingGain(player) : 0;
    this.sling =
      gain > 0
        ? Math.min(1, this.sling + (gain * dt) / SLING_SECONDS)
        : this.sling * (1 - dampFactor(SLING_FADE, dt));
    if (this.sling < 0.01) this.sling = 0;
    if (gain > 0 && this.slinger) {
      this.slinger.stolen += (gain * dt) / SLING_SECONDS;
      if (this.slinger.stolen >= FULL_PASS) {
        this.slinger.stolen = 0;
        this.slinger.passes++;
        this.passes++;
        const { flight } = player;
        flight.fuel = Math.min(flight.fuel + SCOOPED_FUEL, flight.stats.fuelCapacity);
      }
    }
    EngineTrim.of(player).set(
      'sling',
      this.sling > 0 ? { bonus: MAX_SLING * smoothstep(0, 1, this.sling) } : null,
    );
  }

  /** The closer and the faster past a core, the better. Hanging in front of one gains little. */
  private slingGain(player: PlayerShip): number {
    let best = 0;
    const speed = player.velocity.length();
    if (speed < 40) return 0;
    for (const well of this.wells) {
      const distance = Vector3.Distance(player.position, well.position);
      if (distance > well.slingRadius || well.openness < 0.5) continue;
      player.position.subtractToRef(well.position, way);
      const along = Vector3.Dot(way, player.velocity) / Math.max(distance * speed, 1);
      const closeness = 1 - (distance - well.core) / (well.slingRadius - well.core);
      const swing = clamp(1.25 * (1 - along * along), 0.3, 1);
      const gain = swing * clamp(0.45 + closeness, 0.45, 1) * clamp(speed / 150, 0, 1);
      if (gain <= best) continue;
      best = gain;
      this.slinger = well;
    }
    return best;
  }

  /** Pilots who live here do not fly into a core by accident. */
  private steerClear(ship: EnemyShip, dt: number): void {
    for (const well of this.wells) {
      ship.position.subtractToRef(well.position, way);
      const distance = Math.max(way.length(), 1);
      const margin = well.core + ship.boundingRadius + 45;
      if (distance > margin * 1.8) continue;
      const urgency = clamp((margin * 1.8 - distance) / margin, 0, 1);
      ship.velocity.addInPlace(way.scaleInPlace((urgency * 420 * well.openness * dt) / distance));
    }
  }

  /**
   * Speed is the reward of this place, so it must not kill by chance: small ships are swept
   * aside by the wave that runs ahead of a ship that has just been flung, and it hurts them.
   */
  private makeWay(world: World, ship: EnemyShip, player: PlayerShip, dt: number): void {
    ship.position.subtractToRef(player.position, way);
    const speed = player.velocity.length();
    const ahead = Vector3.Dot(way, player.velocity) / Math.max(speed, 1);
    if (ahead < -10 || ahead > BOW_WAVE || speed < 200) return;
    player.velocity.scaleToRef(ahead / speed, out);
    way.subtractInPlace(out);
    const aside = way.length();
    if (aside > 45) return;
    if (aside < 0.5) way.set(0, 1, 0);
    else way.scaleInPlace(1 / aside);
    const isStruck = ahead < 45 && aside < ship.boundingRadius + 14;
    ship.position.addInPlace(way.scaleToRef(BOW_SPEED * dt + (isStruck ? 16 : 0), pull));
    if (!isStruck) return;
    const { x, y, z } = way;
    const inwards = new Vector3(-x, -y, -z);
    const at = ship.position.clone();
    world.damageEntity(ship, 'hull', BOW_DAMAGE, 'rift', at, inwards, way.clone(), player.id);
  }

  private crush(world: World): void {
    this.isCrushed = false;
    for (const well of this.wells) {
      if (well.openness < 0.6) continue;
      for (const entity of [...world.entities]) {
        if (!entity.isAlive || entity.boundingRadius > LARGEST_DRAGGED) continue;
        const isPlayer = entity === world.player;
        if (!isPlayer && !(entity instanceof EnemyShip)) continue;
        if (isPlayer && world.player?.docking) continue;
        if (!isInCore(well, entity.position)) continue;
        if (isPlayer) this.isCrushed = true;
        const part = isPlayer ? world.rng.pick(SHIP_PARTS) : 'hull';
        const amount = (isPlayer ? CRUSH : ALIEN_CRUSH) * TICK;
        well.position.subtractToRef(entity.position, way);
        if (way.lengthSquared() < 1) way.set(0, 1, 0);
        way.normalize();
        out.copyFrom(way).scaleInPlace(-1);
        world.damageEntity(entity, part, amount, 'rift', entity.position, out, way, 0);
      }
    }
  }
}

function isInCore(well: Well, place: Vector3): boolean {
  const reach = well.core * well.openness;
  return Vector3.DistanceSquared(place, well.position) < reach * reach;
}

const way = new Vector3();
const out = new Vector3();
const pull = new Vector3();
