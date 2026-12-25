import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';

import { closestOnSegmentToRef, Contact, overlapShapes } from './collision';
import type { ColliderShape } from './collision';
import { Entity } from './Entity';
import type { Hazard } from './Hazard';
import { PartModel } from './PartModel';
import { mouthAt } from './PortalSystem';
import type { BeamShape } from './PortalSystem';
import type { World } from './World';

const NO_SHAPES: readonly ColliderShape[] = [];

export interface BoulderPlan {
  from: Vector3;
  direction: Vector3;
  /** Metres it flies before it is gone, portals on the way included. */
  length: number;
  radius: number;
  speed: number;
  damage: number;
  /** Seconds between the red corridor and the throw. */
  warning: number;
  /** Who throws it, 0 for the force of nature. */
  ownerId?: number;
}

/**
 * Rock that flies through the arena, along a corridor that was announced. It is not a wall but
 * an attack: it hurts the first thing it meets, friend or foe, and bursts under fire.
 */
export class Boulder extends Entity {
  readonly parts: PartModel;
  /** The world neither bounces ships off it nor stops shots at it: see `step`. */
  readonly shapes = NO_SHAPES;
  readonly boundingRadius: number;
  private leg = 0;
  /** Metres done on the current piece of the way. */
  private done = 0;
  private readonly spin: Quaternion;

  constructor(
    world: World,
    private readonly plan: BoulderPlan,
    /**
     * The way as it was announced, bent through portals. The rock keeps to it even when a
     * portal has moved meanwhile: the warning never lies.
     */
    private readonly legs: readonly Readonly<BeamShape>[],
  ) {
    super('boulder', 'neutral');
    this.surface = 'rock';
    this.boundingRadius = plan.radius;
    this.parts = new PartModel([{ id: 'hull', toughness: 90 + plan.radius * 9, isVital: true }]);
    this.position.copyFrom(plan.from);
    plan.direction.normalizeToRef(this.velocity).scaleInPlace(plan.speed);
    const turn = (): number => world.rng.range(-0.04, 0.04);
    this.spin = Quaternion.RotationYawPitchRoll(turn(), turn(), turn());
  }

  step(world: World, dt: number): void {
    this.rotation.multiplyInPlace(this.spin).normalize();
    this.done += this.plan.speed * dt;
    let leg = this.legs[this.leg];
    if (leg && this.done > leg.length) {
      this.done -= leg.length;
      leg = this.legs[++this.leg];
      if (leg) this.comeOut(world, leg);
    }
    if (!leg) {
      world.destroy(this);
      return;
    }
    leg.direction.scaleToRef(this.done, this.position).addInPlace(leg.origin);
    leg.direction.scaleToRef(this.plan.speed, this.velocity);
    this.takeShots(world);
    if (this.isAlive) this.crush(world);
  }

  override onDestroyed(world: World): void {
    // Only for those who shot it: a rock that has flown its way just bursts.
    if (!this.parts.isDestroyed) return;
    world.pickups.drop(world, 'scrap', 2, this.position, this.velocity);
  }

  private comeOut(world: World, leg: Readonly<BeamShape>): void {
    const from = this.position.clone();
    this.teleport(leg.origin);
    const { portal } = mouthAt(world, leg.origin, leg.radius * 4) ?? {};
    const course = this.velocity.normalizeToNew();
    const turn = new Quaternion();
    Quaternion.FromUnitVectorsToRef(course, leg.direction, turn);
    const to = leg.origin.clone();
    const portalId = portal?.id ?? 0;
    world.events.emit('portalPassed', { entityId: this.id, portalId, from, to, turn });
  }

  private takeShots(world: World): void {
    for (const shot of world.projectiles.pool) {
      if (!shot.isActive || shot.faction !== 'player') continue;
      closestOnSegmentToRef(this.position, shot.previousPosition, shot.position, nearest);
      const reach = this.boundingRadius + shot.weapon.radius;
      if (Vector3.DistanceSquared(nearest, this.position) > reach * reach) continue;
      shot.isActive = false;
      nearest.subtractToRef(this.position, away).normalize();
      shot.velocity.normalizeToRef(course);
      const { damage, ownerId, weapon } = shot;
      world.damageEntity(this, 'hull', damage, weapon.damageKind, nearest, away, course, ownerId);
      if (!this.isAlive) return;
    }
  }

  private crush(world: World): void {
    for (const entity of world.entities) {
      if (entity === this || !entity.isAlive || entity.isUntouchable) continue;
      if (entity instanceof Boulder || entity.id === this.plan.ownerId) continue;
      const reach = this.boundingRadius + entity.boundingRadius;
      if (Vector3.DistanceSquared(entity.position, this.position) > reach * reach) continue;
      if (!overlapShapes(this.position, this.boundingRadius, entity.shapes, entity, contact)) {
        continue;
      }
      this.velocity.normalizeToRef(course);
      world.damageEntity(
        entity,
        contact.part,
        this.plan.damage,
        'kinetic',
        contact.point,
        contact.normal,
        course.clone(),
        this.plan.ownerId ?? this.id,
      );
      world.destroy(this);
      return;
    }
  }
}

/** Waits for the moment of the throw. The warning may be called off until then. */
class Throw implements Hazard {
  readonly kind = 'throw';
  isActive = true;

  constructor(
    private readonly plan: BoulderPlan,
    private readonly legs: readonly Readonly<BeamShape>[],
    private readonly startsAt: number,
    private readonly telegraphId: number,
  ) {}

  step(world: World): void {
    const isCalledOff = !world.telegraphs.active.some(({ id }) => id === this.telegraphId);
    if (isCalledOff) this.isActive = false;
    else if (world.time >= this.startsAt) {
      this.isActive = false;
      world.spawn(new Boulder(world, this.plan, this.legs));
    }
  }
}

/**
 * Announces the corridor of a rock and throws it. The corridor stays red until the rock has
 * passed the player, and bends through portals like the rock itself will.
 */
export function throwBoulder(world: World, plan: BoulderPlan): void {
  const { from, direction, length, radius, speed, ownerId = 0 } = plan;
  const warning = Math.max(MIN_TELEGRAPH_SECONDS, plan.warning);
  const legs = world.portals.fold(world, { kind: 'beam', origin: from, direction, length, radius });
  let travelled = 0;
  let first = 0;
  for (const leg of legs) {
    const end = leg.origin.add(leg.direction.scale(leg.length));
    const place = world.player?.position ?? end;
    closestOnSegmentToRef(place, leg.origin, end, nearest);
    const until = travelled + Vector3.Distance(leg.origin, nearest) + radius * 2;
    travelled += leg.length;
    const telegraph = world.telegraphs.warn(world, {
      ownerId,
      shape: { ...leg, kind: 'corridor' },
      // Never gone before the throw, or the throw would count as called off.
      delay: warning + Math.max(until / speed, 0.05),
      onLand: () => undefined,
    });
    first ||= telegraph.id;
  }
  world.hazards.push(new Throw(plan, legs, world.time + warning, first));
}

const contact = new Contact();
const nearest = new Vector3();
const away = new Vector3();
const course = new Vector3();
