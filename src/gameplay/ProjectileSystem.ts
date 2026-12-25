import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Faction } from '@/contracts/surfaces';

import { applyAmmo } from './ammo';
import { clamp, dampFactor } from './mathUtils';
import { weakSpotsToRef } from './weakSpots';
import type { WeakSpot } from './weakSpots';
import type { WeaponDef } from './weapons';
import type { World, WorldHit } from './World';

/** One live shot. Objects are pooled: read them during the frame, do not keep them. */
export class Projectile {
  isActive = false;
  weapon!: WeaponDef;
  faction: Faction = 'neutral';
  ownerId = 0;
  targetId = 0;
  damage = 0;
  age = 0;
  /** Portals it went through. A trail has to be cut when this changes. */
  hops = 0;
  readonly position = new Vector3();
  readonly previousPosition = new Vector3();
  readonly velocity = new Vector3();
}

const POOL_SIZE = 1536;
/** Ships that one piercing shot can go through in one step. */
const MOST_PIERCED = 6;
/** Hulls from this size on stop a piercing shot. Metres. */
const THICK_HULL = 30;

/** Moves every shot, steers missiles, and reports what they hit. */
export class ProjectileSystem {
  readonly pool: readonly Projectile[] = Array.from({ length: POOL_SIZE }, () => new Projectile());
  private cursor = 0;

  fire(
    weapon: WeaponDef,
    faction: Faction,
    ownerId: number,
    position: Vector3,
    velocity: Vector3,
    damage: number,
    targetId = 0,
  ): void {
    const shot = this.take();
    shot.isActive = true;
    shot.weapon = weapon;
    shot.faction = faction;
    shot.ownerId = ownerId;
    shot.targetId = targetId;
    shot.damage = damage;
    shot.age = 0;
    shot.hops = 0;
    shot.position.copyFrom(position);
    shot.previousPosition.copyFrom(position);
    shot.velocity.copyFrom(velocity);
  }

  clear(): void {
    for (const shot of this.pool) shot.isActive = false;
  }

  step(world: World, step: number): void {
    for (const shot of this.pool) {
      if (!shot.isActive) continue;
      // Near a gravity well shots hang in the air, except those of the player: the lead marker
      // has to be right there as well.
      const dt = shot.faction === 'player' ? step : step * world.paceAt(shot.position);
      shot.age += dt;
      if (shot.age >= shot.weapon.life) {
        shot.isActive = false;
        if (shot.weapon.blastRadius > 0) this.explode(world, shot);
        continue;
      }
      if (shot.weapon.homing > 0 && shot.targetId !== 0) steer(world, shot, dt);
      if (shot.weapon.trigger !== undefined && this.stepMine(world, shot, dt)) continue;
      shot.previousPosition.copyFrom(shot.position);
      shot.position.addInPlaceFromFloats(
        shot.velocity.x * dt,
        shot.velocity.y * dt,
        shot.velocity.z * dt,
      );
      world.portals.carryShot(world, shot);
      this.collide(world, shot);
    }
  }

  private collide(world: World, shot: Projectile): void {
    from.copyFrom(shot.previousPosition);
    for (let i = 0; i < MOST_PIERCED; i++) {
      const { player } = world;
      const margin = player?.id === shot.ownerId ? player.assist.marginOf(world) : 0;
      const hit = world.sweep(from, shot.position, shot.weapon.radius, shot.faction, margin);
      if (!hit) return;
      const { entity } = hit;
      const isStopped = !shot.weapon.isPiercing || !entity || entity.boundingRadius > THICK_HULL;
      if (isStopped) {
        this.strike(world, shot, hit);
        return;
      }
      // Out on the far side, and on from there. The rest of the way in this step may be over.
      shot.velocity.normalizeToRef(onward);
      hit.contact.point.addToRef(onward.scaleInPlace(entity.boundingRadius * 2), from);
      end.copyFrom(shot.position);
      this.strike(world, shot, hit);
      shot.isActive = true;
      const isPast =
        Vector3.DistanceSquared(shot.previousPosition, from) >
        Vector3.DistanceSquared(shot.previousPosition, end);
      shot.position.copyFrom(isPast ? from : end);
      if (isPast) return;
    }
  }

  private strike(world: World, shot: Projectile, hit: WorldHit): void {
    shot.isActive = false;
    shot.position.copyFrom(hit.contact.point);
    shot.velocity.normalizeToRef(direction);
    const { entity } = hit;
    if (entity && shot.weapon.ammo) applyAmmo(world, shot.weapon.ammo, entity, hit, shot);
    else world.resolveHit(hit, direction, shot.damage, shot.weapon.damageKind, shot.ownerId);
    if (shot.weapon.blastRadius > 0) this.explode(world, shot);
  }

  /** Mines stop, pull enemies in and go off when one is close. Returns true once it is gone. */
  private stepMine(world: World, shot: Projectile, dt: number): boolean {
    shot.velocity.scaleInPlace(1 - dampFactor(0.7, dt));
    const { trigger = 0, pull = 0 } = shot.weapon;
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.faction === shot.faction) continue;
      const gap = Vector3.Distance(entity.position, shot.position) - entity.boundingRadius;
      if (gap < trigger && shot.age > 0.4) {
        shot.isActive = false;
        this.explode(world, shot);
        return true;
      }
      if (gap > pull || entity.boundingRadius > 30) continue;
      shot.position.subtractToRef(entity.position, wanted).normalize();
      entity.velocity.addInPlace(wanted.scaleInPlace(220 * dt));
    }
    return false;
  }

  private explode(world: World, shot: Projectile): void {
    world.events.emit('blast', {
      position: shot.position.clone(),
      radius: shot.weapon.blastRadius,
      damage: shot.weapon.damageKind,
    });
    world.blast(
      shot.position,
      shot.weapon.blastRadius,
      shot.damage * 0.6,
      shot.weapon.damageKind,
      shot.faction,
      shot.ownerId,
    );
  }

  private take(): Projectile {
    const { pool } = this;
    const start = this.cursor;
    // Oldest slots come first, so a full pool drops shots that are about to fade anyway.
    let index = start;
    do {
      const shot = pool[index];
      index = (index + 1) % POOL_SIZE;
      if (shot && !shot.isActive) {
        this.cursor = index;
        return shot;
      }
    } while (index !== start);
    this.cursor = (start + 1) % POOL_SIZE;
    return pool[start] ?? new Projectile();
  }
}

function steer(world: World, shot: Projectile, dt: number): void {
  if (world.portals.isHeadedIn(world, shot.position, shot.velocity)) return;
  const target = world.entity(shot.targetId);
  if (!target?.isAlive) {
    shot.targetId = 0;
    return;
  }
  const speed = shot.velocity.length();
  shot.velocity.scaleToRef(1 / speed, direction);
  // On something large it makes for the closest part that it can hurt.
  soft.copyFrom(target.position);
  let nearest = Infinity;
  for (const spot of weakSpotsToRef(target, spots)) {
    const gap = Vector3.DistanceSquared(spot.position, shot.position);
    if (!spot.isOpen || gap >= nearest) continue;
    nearest = gap;
    soft.copyFrom(spot.position);
  }
  soft.subtractToRef(shot.position, wanted);
  // Lead the target by the flight time that is left.
  const eta = clamp(wanted.length() / speed, 0, 1.5);
  wanted.addInPlaceFromFloats(
    target.velocity.x * eta,
    target.velocity.y * eta,
    target.velocity.z * eta,
  );
  wanted.normalize();
  const angle = Math.acos(clamp(Vector3.Dot(direction, wanted), -1, 1));
  if (angle < 1e-4) return;
  const share = Math.min(1, (shot.weapon.homing * dt) / angle);
  Vector3.LerpToRef(direction, wanted, share, direction);
  if (direction.lengthSquared() < 1e-6) return;
  direction.normalize().scaleToRef(speed, shot.velocity);
}

const direction = new Vector3();
const wanted = new Vector3();
const soft = new Vector3();
const spots: WeakSpot[] = [];
const from = new Vector3();
const end = new Vector3();
const onward = new Vector3();
