import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { SHIP_PARTS } from '@/contracts/parts';

import { Contact } from '../collision';
import type { Entity } from '../Entity';
import type { Hazard } from '../Hazard';
import { clamp } from '../mathUtils';
import type { Obstacle } from '../ObstacleField';
import { directionToSun } from '../shade';
import { Station } from '../Station';
import type { World } from '../World';

/** Wreckage smaller than this lets the radiation through. */
const MIN_COVER_RADIUS = 13;
/** Metres towards the star within which something can give cover. */
const COVER_REACH = 1500;
const STRIDE = 380;
const TICK = 0.1;
/** Damage per tick in the open: no single one lowers a part of an intact ship. */
const PLAYER_BURN = 9.5;
const ALIEN_BURN = 16;
const LOAD_BURN = 14;
/** Seconds of dead instruments after a pass in the open. */
const BLIND_SECONDS = 1.3;
/** Places around a ship that are looked at for cover: directions times distances. */
const SEARCH = [28, 55, 95, 150, 230] as const;
/** Metres to the wrecks behind which a pilot looks for cover without being told. */
const COVER_RANGE = 1100;
/** Radii that are tried to see how wide a shadow is. The first one just holds a ship. */
const COVER_WIDTHS = [15, 24, 36, 52, 75, 105] as const;

export interface BeamPlan {
  /** Seconds until the beam reaches the middle of the area for the first time. */
  first: number;
  /** Seconds from one pass to the next. */
  period: number;
}

/**
 * The beam of the neutron star, the rule of chapter 6: a lighthouse of radiation whose light
 * sweeps the area in a steady rhythm. Metal between the ship and the star keeps it off. Friend
 * and foe burn alike.
 */
export class PulsarBeam implements Hazard {
  readonly kind = 'pulsarBeam';
  isActive = true;
  /** Unit vector to the star. */
  readonly star: Vector3;
  /** Unit vector in which the beam moves over the area, across the light. */
  readonly way: Vector3;
  /** Half the thickness of the beam along `way`, metres. */
  readonly halfWidth = 135;
  /** Metres per second. */
  readonly speed = 640;
  /** The player has metal between the ship and the star right now. */
  isPlayerCovered = false;
  /** 1 while the beam is on the ship of the player, whether it is covered or not. */
  glare = 0;
  /** Passes that hit the player in the open. */
  hits = 0;
  private readonly start: number;
  private tick = 0;
  private look = 0;
  private struckPass = -1;

  constructor(
    world: World,
    readonly plan: Readonly<BeamPlan>,
  ) {
    this.star = directionToSun(world);
    this.way = Vector3.Cross(Vector3.UpReadOnly, this.star).normalize();
    this.start = world.time + plan.first;
  }

  static of(world: World): PulsarBeam | null {
    return world.hazards.find((hazard) => hazard instanceof PulsarBeam) ?? null;
  }

  /** Place of the beam along `way` at a time, measured from the origin. */
  placeAt(time: number): number {
    const { period } = this.plan;
    // Before the first pass it waits far out at the side.
    const since = Math.max(0, time - this.start + period / 2);
    return (((since % period) + period) % period) * this.speed - (period / 2) * this.speed;
  }

  /** Seconds until the edge of the beam reaches a point, 0 while it is on it. */
  secondsUntil(point: Vector3, time: number): number {
    const gap = Vector3.Dot(point, this.way) - this.placeAt(time);
    if (Math.abs(gap) <= this.halfWidth) return 0;
    const lap = this.plan.period * this.speed;
    const wait = Math.max(0, this.start - this.plan.period / 2 - time);
    return wait + ((((gap - this.halfWidth) % lap) + lap) % lap) / this.speed;
  }

  isCovered(world: World, point: Vector3, self?: Entity): boolean {
    for (let along = 0; along < COVER_REACH; along += STRIDE) {
      this.star.scaleToRef(along, from).addInPlace(point);
      this.star.scaleToRef(along + STRIDE, to).addInPlace(point);
      const rock = world.obstacles.sweep(from, to, 0.6, contact);
      if (rock && isCover(rock)) return true;
    }
    this.star.scaleToRef(COVER_REACH, to).addInPlace(point);
    for (const entity of world.entities) {
      if (entity === self || !entity.isAlive || entity.boundingRadius < 40) continue;
      if (Vector3.Distance(entity.position, point) > COVER_REACH + entity.boundingRadius) continue;
      const along = clamp(
        Vector3.Dot(entity.position.subtractToRef(point, from), this.star),
        0,
        COVER_REACH,
      );
      this.star.scaleToRef(along, from).addInPlace(point);
      // Large hulls count as a ball that is a little smaller than their bounds.
      if (Vector3.Distance(from, entity.position) < entity.boundingRadius * 0.55 && along > 5) {
        return true;
      }
    }
    return false;
  }

  /** A free place where metal keeps the beam off, no more than `range` from `point`, or null. */
  findCover(world: World, point: Vector3, self: Entity, range = COVER_RANGE): Vector3 | null {
    if (this.isCovered(world, point, self)) return point.clone();
    for (const distance of SEARCH) {
      for (const direction of DIRECTIONS) {
        direction.scaleToRef(distance, spot).addInPlace(point);
        if (world.obstacles.overlap(spot, 13, contact)) continue;
        if (!this.isCovered(world, spot, self)) continue;
        if (world.obstacles.sweep(point, spot, 7, contact)) continue;
        return spot.clone();
      }
    }
    // Further away: the shadow side of a large piece.
    let best: Vector3 | null = null;
    let nearest = range;
    for (const rock of [...world.obstacles.near(point, nearest)]) {
      if (rock.shapes || rock.radius < 34) continue;
      this.star.scaleToRef(-(rock.radius + 32), spot).addInPlace(rock.position);
      const gap = Vector3.Distance(spot, point) - rock.radius;
      if (gap >= nearest || world.obstacles.overlap(spot, 14, contact)) continue;
      nearest = gap;
      best = spot.clone();
    }
    return best;
  }

  /** Radius of the shadow around a covered place, metres. */
  widthOfCover(world: World, place: Vector3, self: Entity): number {
    Vector3.CrossToRef(this.star, this.way, across);
    let radius: number = COVER_WIDTHS[0];
    for (const wide of COVER_WIDTHS) {
      for (const side of [this.way, across]) {
        for (const sign of [-wide, wide]) {
          side.scaleToRef(sign, spot).addInPlace(place);
          if (!this.isCovered(world, spot, self)) return radius;
        }
      }
      radius = wide;
    }
    return radius;
  }

  step(world: World, dt: number): void {
    const { player } = world;
    this.look -= dt;
    if (player?.isAlive && this.look <= 0) {
      this.look = 0.12;
      this.isPlayerCovered = this.isCovered(world, player.position, player);
    }
    const place = this.placeAt(world.time);
    const gap = player ? Math.abs(Vector3.Dot(player.position, this.way) - place) : Infinity;
    this.glare = clamp(1.6 - gap / this.halfWidth, 0, 1);
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = TICK;
    for (const entity of [...world.entities]) {
      if (!entity.isAlive || entity.isUntouchable) continue;
      // Built to stay out here, or dead for a hundred years already.
      if (
        entity.faction === 'neutral' ||
        entity instanceof Station ||
        entity.kind === 'prop_sentry'
      )
        continue;
      if (Math.abs(Vector3.Dot(entity.position, this.way) - place) > this.halfWidth) continue;
      if (this.isCovered(world, entity.position, entity)) continue;
      this.burn(world, entity);
    }
  }

  private burn(world: World, entity: Entity): void {
    const { player } = world;
    const isPlayer = entity === player;
    // Armour that lets nothing through does not mind the beam either.
    const open = [...entity.parts.ids()].filter((id) => entity.parts.armourOf(id) < 0.9);
    if (open.length === 0) return;
    const part = isPlayer ? world.rng.pick(SHIP_PARTS) : world.rng.pick(open);
    const amount = isPlayer ? PLAYER_BURN : entity.faction === 'alien' ? ALIEN_BURN : LOAD_BURN;
    const at = entity.position.add(this.star.scale(entity.boundingRadius * 0.6));
    const into = this.star.negate();
    world.damageEntity(entity, part, amount, 'electric', at, this.star, into, 0);
    if (!isPlayer || !player.isAlive) return;
    const pass = Math.floor((world.time - this.start) / this.plan.period + 0.5);
    if (pass === this.struckPass) return;
    this.struckPass = pass;
    this.hits++;
    player.disrupt(world, BLIND_SECONDS);
  }
}

function isCover(rock: Obstacle): boolean {
  return rock.radius >= MIN_COVER_RADIUS;
}

/** Evenly spread over the sphere. */
const DIRECTIONS = Array.from({ length: 26 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 26;
  const r = Math.sqrt(1 - y * y);
  return new Vector3(r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963));
});
const from = new Vector3();
const to = new Vector3();
const spot = new Vector3();
const across = new Vector3();
const contact = new Contact();
