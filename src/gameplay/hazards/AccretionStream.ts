import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { SHIP_PARTS } from '@/contracts/parts';
import { discDensity, discFlowToRef } from '@/world/gen/places/accretionStorm';
import type { AccretionDisc } from '@/world/gen/places/accretionStorm';

import { predict } from '../enemies/attacks';
import { Emplacement } from '../enemies/Emplacement';
import { EnemyShip } from '../enemies/EnemyShip';
import type { Hazard } from '../Hazard';
import { clamp, damp, smoothstep } from '../mathUtils';
import type { World } from '../World';

/** Rocks smaller than this are too small to hide behind. */
export const MIN_LEE_RADIUS = 45;
/** The quiet water behind a rock is this many of its radii long. */
const LEE_LENGTH = 5;
/** Longest way upstream at which a rock is still felt, metres. */
const LEE_REACH = 1400;
const PROBE_STEP = 350;
/** Sideways push in the open, metres per second squared. */
const PUSH = 185;
const ALIEN_PUSH = 90;
const TICK = 0.25;
/** Damage per second in the open, at full density. The shield takes it as long as it lasts. */
const BURN = 19;
const ALIEN_BURN = 4;
const LANE = { damage: 46, warning: 1.7, length: 2600, radius: 42 } as const;

/** A thread of white heat that shoots down the stream, straight through the ship. */
export interface LanePlan {
  /** Seconds between two of them. */
  every: number;
  /** Threads at a time, one of them on the ship and the others above and below. */
  count: number;
}

/** Share of the stream that gets through to a place, 0 right behind a large rock. */
export function streamShare(world: World, disc: AccretionDisc, place: Vector3): number {
  discFlowToRef(disc, place, flow);
  let share = 1;
  for (let along = 0; along <= LEE_REACH; along += PROBE_STEP) {
    flow.scaleToRef(-along, probe).addInPlace(place);
    for (const rock of world.obstacles.near(probe, PROBE_STEP / 2)) {
      if (rock.radius < MIN_LEE_RADIUS) continue;
      place.subtractToRef(rock.position, offset);
      const behind = Vector3.Dot(offset, flow);
      const length = rock.radius * LEE_LENGTH;
      if (behind < -rock.radius * 0.3 || behind > length) continue;
      const across = Math.sqrt(Math.max(0, offset.lengthSquared() - behind * behind));
      // The stream closes again behind the rock.
      const width = rock.radius * (1.08 - (0.55 * Math.max(0, behind)) / length);
      share = Math.min(share, smoothstep(width * 0.72, width * 1.05, across));
    }
  }
  return share;
}

/**
 * The burning disc around the black hole: a constant stream of glowing matter, the wind of
 * chapter 10. It drags ships along and grinds down their shields, except in the lee of large
 * rocks. Now and then a thread of white heat shoots down the stream, with a red warning.
 */
export class AccretionStream implements Hazard {
  readonly kind = 'accretionStream';
  isActive = true;
  /** Thickness of the matter around the ship, from 0 above the disc to 1 in its middle. */
  density = 0;
  /** Share of the full force that hits the ship: density, less what a rock keeps off. */
  exposure = 0;
  lanes: LanePlan | null = null;

  private share = 1;
  private tick = 0;
  private laneClock = 0;
  private id = 0;

  constructor(readonly disc: AccretionDisc) {}

  /** In the thick of it, but behind a rock. */
  get isInLee(): boolean {
    return this.density > 0.12 && this.share < 0.35;
  }

  flowAtToRef(place: Vector3, out: Vector3): Vector3 {
    return discFlowToRef(this.disc, place, out);
  }

  step(world: World, dt: number): void {
    if (this.id === 0) this.id = world.takeId();
    this.tick -= dt;
    const isDue = this.tick <= 0;
    if (isDue) this.tick = TICK;
    const { player, projectiles } = world;
    if (player?.isAlive && !player.docking) {
      this.density = discDensity(this.disc, player.position);
      if (isDue) this.share = streamShare(world, this.disc, player.position);
      this.exposure = damp(this.exposure, this.density * this.share, 0.15, dt);
      this.flowAtToRef(player.position, flow);
      player.velocity.addInPlace(flow.scaleInPlace(PUSH * this.exposure * dt));
      if (isDue && this.exposure > 0.08) {
        this.burn(world, player.position, player.id, BURN * this.exposure);
      }
      this.stepLanes(world, dt);
    } else this.exposure = 0;
    for (const entity of world.entities) {
      if (!entity.isAlive || !(entity instanceof EnemyShip)) continue;
      if (entity instanceof Emplacement || entity.boundingRadius > 40) continue;
      const force = discDensity(this.disc, entity.position);
      if (force < 0.05) continue;
      this.flowAtToRef(entity.position, flow);
      entity.velocity.addInPlace(flow.scaleInPlace(ALIEN_PUSH * force * dt));
      if (isDue) this.burn(world, entity.position, entity.id, ALIEN_BURN * force);
    }
    for (const shot of projectiles.pool) {
      if (!shot.isActive || shot.faction !== 'alien') continue;
      const force = discDensity(this.disc, shot.position);
      if (force < 0.05) continue;
      shot.velocity.addInPlace(
        this.flowAtToRef(shot.position, flow).scaleInPlace(PUSH * force * dt),
      );
    }
  }

  private burn(world: World, place: Vector3, entityId: number, perSecond: number): void {
    const entity = world.entity(entityId);
    if (!entity || entity.isUntouchable) return;
    const part = entity === world.player ? world.rng.pick(SHIP_PARTS) : 'hull';
    const way = this.flowAtToRef(place, new Vector3());
    const at = place.subtract(way.scale(entity.boundingRadius * 0.6));
    world.damageEntity(entity, part, perSecond * TICK, 'kinetic', at, way.scale(-1), way, 0);
  }

  /** Threads only strike ships in the open: a rock would stop them. */
  private stepLanes(world: World, dt: number): void {
    const { lanes } = this;
    const { player } = world;
    if (!lanes || !player) return;
    this.laneClock -= dt;
    if (this.laneClock > 0) return;
    if (this.exposure < 0.4) {
      this.laneClock = 0.5;
      return;
    }
    this.laneClock = lanes.every * world.director.pause;
    const goal = predict(player, world.director.warningTime(LANE.warning) * 0.75);
    for (let i = 0; i < lanes.count; i++) {
      const lift = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * 150;
      this.throwLane(world, goal.add(this.disc.normal.scale(lift)));
    }
  }

  private throwLane(world: World, through: Vector3): void {
    const direction = this.flowAtToRef(through, new Vector3());
    const shape = {
      kind: 'corridor',
      origin: through.subtract(direction.scale(LANE.length * 0.55)),
      direction,
      length: LANE.length,
      radius: LANE.radius,
    } as const;
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(LANE.warning),
      onLand: () => {
        world.strike(shape, LANE.damage, 'explosive', 'neutral', this.id);
        world.events.emit('beamFired', {
          ownerId: this.id,
          damage: 'explosive',
          origin: shape.origin.clone(),
          end: shape.origin.add(direction.scale(shape.length)),
          radius: LANE.radius * 0.6,
          seconds: 0.6,
        });
      },
    });
  }
}

/** A good place to wait behind a rock: close to it, but with room to turn. */
export function leeOf(
  disc: AccretionDisc,
  rock: { readonly position: Vector3; readonly radius: number },
): Vector3 {
  discFlowToRef(disc, rock.position, flow);
  return flow.scale(rock.radius + clamp(rock.radius * 0.6, 60, 130)).addInPlace(rock.position);
}

const flow = new Vector3();
const probe = new Vector3();
const offset = new Vector3();
