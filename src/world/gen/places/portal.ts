import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '@/gameplay/collision';
import type { Entity } from '@/gameplay/Entity';
import type { Hazard } from '@/gameplay/Hazard';
import { clamp } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

import { boundingRadius } from './place';
import type { PlaceObstacle } from './place';

/** One ring. Its opening lies across its local Z axis. */
export interface PortalRing {
  position: Vector3;
  rotation: Quaternion;
  /** Radius of the opening in metres. */
  radius: number;
}

/** Two rings that lead to each other. What flies into one leaves the other in the same sense. */
export interface PortalPair {
  a: PortalRing;
  b: PortalRing;
}

/** Thickness of the solid ring around the opening, as a share of its radius. */
export const RING_THICKNESS = 0.2;
const RING_COLUMNS = 20;

/** Solid ring around the opening. The placement of the obstacle is that of the ring itself. */
export function portalObstacle(ring: PortalRing): PlaceObstacle {
  const thick = (ring.radius * RING_THICKNESS) / 2;
  const middle = ring.radius + thick;
  const foot = (k: number): Vector3 => {
    const angle = (k / RING_COLUMNS) * 2 * Math.PI;
    return new Vector3(Math.cos(angle) * middle, Math.sin(angle) * middle, 0);
  };
  const shapes: ColliderShape[] = Array.from({ length: RING_COLUMNS }, (_, k) => ({
    kind: 'capsule',
    part: 'hull',
    from: foot(k),
    to: foot(k + 1),
    radius: thick,
  }));
  return {
    position: ring.position.clone(),
    rotation: ring.rotation.clone(),
    radius: boundingRadius(shapes),
    shapes,
    surface: 'metal',
  };
}

/** Rotation that turns directions seen at one ring into those at the other. */
export function turnBetween(from: PortalRing, to: PortalRing): Quaternion {
  return to.rotation.multiply(Quaternion.Inverse(from.rotation)).normalize();
}

/** True if the way from `start` to `end` leads through the opening. */
export function crossesRing(ring: PortalRing, start: Vector3, end: Vector3): boolean {
  Vector3.Forward().rotateByQuaternionToRef(ring.rotation, axis);
  const before =
    (start.x - ring.position.x) * axis.x +
    (start.y - ring.position.y) * axis.y +
    (start.z - ring.position.z) * axis.z;
  const after =
    (end.x - ring.position.x) * axis.x +
    (end.y - ring.position.y) * axis.y +
    (end.z - ring.position.z) * axis.z;
  // Exactly on the plane counts for the side it goes to, so nothing passes twice.
  if (before < 0 === after < 0) return false;
  Vector3.LerpToRef(start, end, before / (before - after), point);
  return Vector3.DistanceSquared(point, ring.position) < ring.radius * ring.radius;
}

/** Moves a point from one ring to the same place at the other. Changes `point` itself. */
export function carryPoint(from: PortalRing, to: PortalRing, turn: Quaternion, p: Vector3): void {
  p.subtractInPlace(from.position);
  p.applyRotationQuaternionInPlace(turn);
  p.scaleInPlace(to.radius / from.radius).addInPlace(to.position);
}

/** Carries ships and shots through a pair of rings. */
export class PortalHazard implements Hazard {
  readonly kind = 'portal';
  isActive = true;
  /** Closed rings let everything fly on to what lies behind them. */
  isOpen = true;
  /** Called after an entity came out of `to`, for sound, effects and the camera. */
  onPass: ((entity: Entity, from: PortalRing, to: PortalRing) => void) | null = null;

  private readonly there: Quaternion;
  private readonly back: Quaternion;

  constructor(readonly pair: PortalPair) {
    this.there = turnBetween(pair.a, pair.b);
    this.back = turnBetween(pair.b, pair.a);
  }

  step(world: World): void {
    if (!this.isOpen) return;
    const { a, b } = this.pair;
    for (const entity of world.entities) {
      if (!entity.isAlive) continue;
      if (crossesRing(a, entity.previousPosition, entity.position)) {
        this.carry(world, entity, a, b, this.there);
      } else if (crossesRing(b, entity.previousPosition, entity.position)) {
        this.carry(world, entity, b, a, this.back);
      }
    }
    for (const shot of world.projectiles.pool) {
      if (!shot.isActive) continue;
      const isAtA = crossesRing(a, shot.previousPosition, shot.position);
      if (!isAtA && !crossesRing(b, shot.previousPosition, shot.position)) continue;
      const turn = isAtA ? this.there : this.back;
      if (isAtA) carryPoint(a, b, turn, shot.position);
      else carryPoint(b, a, turn, shot.position);
      shot.previousPosition.copyFrom(shot.position);
      shot.velocity.applyRotationQuaternionInPlace(turn);
    }
  }

  private carry(
    world: World,
    entity: Entity,
    from: PortalRing,
    to: PortalRing,
    turn: Quaternion,
  ): void {
    carried.copyFrom(entity.position);
    carryPoint(from, to, turn, carried);
    turn.multiplyToRef(entity.rotation, turned);
    speed.copyFrom(entity.velocity).applyRotationQuaternionInPlace(turn);
    // The ship of the player also keeps its aim, which has to turn with it.
    if (entity === world.player) world.player.place(carried, turned);
    else entity.teleport(carried, turned);
    entity.velocity.copyFrom(speed);
    this.onPass?.(entity, from, to);
  }
}

/** A knot in space that pulls everything towards it. */
export interface GravityWell {
  position: Vector3;
  /** Radius of the dark core. */
  core: number;
  /** Distance at which the pull ends. */
  reach: number;
  /** Pull at the core in metres per second squared. Negative wells push away. */
  strength: number;
}

/** Strength of a well at a point as a share of its full pull, 0 outside its reach. */
export function wellShare(well: GravityWell, p: { x: number; y: number; z: number }): number {
  const { position, core, reach } = well;
  const d = Math.hypot(p.x - position.x, p.y - position.y, p.z - position.z);
  const t = clamp(1 - (d - core) / (reach - core), 0, 1);
  return t * t;
}

/** Adds the pull of a well at `p` to `out`, in metres per second squared. */
export function addPull(well: GravityWell, p: Vector3, out: Vector3): void {
  const share = wellShare(well, p);
  if (share <= 0) return;
  well.position.subtractToRef(p, way);
  const d = way.length();
  if (d < 1e-3) return;
  out.addInPlace(way.scaleInPlace((well.strength * share) / d));
}

/** Pulls ships and bends the paths of shots. */
export class GravityHazard implements Hazard {
  readonly kind = 'gravity';
  isActive = true;

  constructor(readonly wells: readonly GravityWell[]) {}

  step(world: World, dt: number): void {
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.faction === 'neutral') continue;
      this.pull(entity.position, entity.velocity, dt);
    }
    for (const shot of world.projectiles.pool) {
      if (shot.isActive) this.pull(shot.position, shot.velocity, dt);
    }
  }

  private pull(position: Vector3, velocity: Vector3, dt: number): void {
    sum.setAll(0);
    for (const well of this.wells) addPull(well, position, sum);
    velocity.addInPlace(sum.scaleInPlace(dt));
  }
}

const axis = new Vector3();
const point = new Vector3();
const carried = new Vector3();
const turned = new Quaternion();
const speed = new Vector3();
const way = new Vector3();
const sum = new Vector3();
