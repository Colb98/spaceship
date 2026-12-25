import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { TelegraphShape } from '@/contracts/telegraph';

import { closestOnSegmentToRef, sweepSphere } from './collision';
import type { Entity } from './Entity';
import type { Obstacle } from './ObstacleField';
import type { World } from './World';

export type BeamShape = Extract<TelegraphShape, { kind: 'beam' }>;

/** Crystals from this radius on throw light back; it shines through smaller ones. */
export const MIN_REFLECTOR_RADIUS = 36;
/** Spikes reach out to the radius of a crystal. The mass that light meets lies further in. */
const CRYSTAL_CORE = 0.6;
/** The way of the light is searched in pieces, so that it only looks at crystals nearby. */
const STRIDE = 600;
/** Share of its strength a laser shot keeps when it bounces. */
const BOUNCE_KEEPS = 0.8;
/** Below this share of its strength a shot is spent. Together: four bounces. */
const SPENT_BELOW = 0.4;

/** An entity that throws light back: a plate like a mirror, or an echo crystal to the sender. */
export interface MirrorBody extends Entity {
  readonly reflects: 'flat' | 'echo';
  /** Normal of a plate, unit length. Either side of it works. */
  readonly face: Vector3;
  /** Radius of the plate or of the crystal, for light. */
  readonly lightRadius: number;
}

export type Reflector = Obstacle | MirrorBody;

export function isMirror(entity: Entity): entity is MirrorBody {
  return 'reflects' in entity;
}

export function isReflectiveObstacle(obstacle: Obstacle): boolean {
  return obstacle.surface === 'crystal' && obstacle.radius >= MIN_REFLECTOR_RADIUS;
}

export interface LightQuery {
  /** Metres of all legs together. */
  length: number;
  bounces: number;
  /** Radius of the beam. Only its middle line decides where it bounces. */
  radius: number;
  /** The light ends on this entity. */
  target?: Entity | null;
}

/** A beam folded over crystals and mirrors. The legs are reused by the next trace into it. */
export class LightPath {
  readonly legs: BeamShape[] = [];
  /** What threw the light back at the end of each leg, null where it stopped. */
  readonly bouncedOff: (Reflector | null)[] = [];
  count = 0;
  /** The light arrived at the target of the query. */
  hasArrived = false;

  /** Legs of the last trace. */
  get active(): readonly BeamShape[] {
    return this.legs.slice(0, this.count);
  }

  endToRef(out: Vector3): Vector3 {
    const leg = this.legs[this.count - 1];
    if (!leg) return out;
    return leg.direction.scaleToRef(leg.length, out).addInPlace(leg.origin);
  }

  /** Writes the next leg and moves on. */
  push(from: Vector3, way: Vector3, length: number, radius: number, off: Reflector | null): void {
    let leg = this.legs[this.count];
    if (!leg) {
      leg = { kind: 'beam', origin: new Vector3(), direction: new Vector3(), length, radius };
      this.legs.push(leg);
    }
    leg.origin.copyFrom(from);
    leg.direction.copyFrom(way);
    leg.length = length;
    leg.radius = radius;
    this.bouncedOff[this.count] = off;
    this.count++;
  }
}

/**
 * Follows a beam through the world: it bounces off large crystals and mirrors, and ends at
 * planets, at the target of the query, or when its length is used up.
 */
export function traceLight(
  world: World,
  origin: Vector3,
  direction: Vector3,
  query: LightQuery,
  out: LightPath,
): LightPath {
  out.count = 0;
  out.hasArrived = false;
  from.copyFrom(origin);
  way.copyFrom(direction).normalize();
  let left = query.length;
  let last: Reflector | null = null;
  for (let i = 0; i <= query.bounces && left > 1; i++) {
    meet(world, left, last, query.target ?? null);
    const { reflector, distance } = met;
    out.push(from, way, distance, query.radius, reflector);
    out.hasArrived = met.isTarget;
    if (!reflector) break;
    left -= distance;
    from.addInPlace(way.scaleToRef(distance, scratch));
    throwBack(reflector, met.normal, way);
    last = reflector;
  }
  return out;
}

/** Point on a reflector over which light from `start` reaches `goal`. False when it cannot. */
export function bouncePointToRef(
  reflector: Reflector,
  start: Vector3,
  goal: Vector3,
  out: Vector3,
): boolean {
  const { position } = reflector;
  if ('reflects' in reflector) {
    // A plate shows the goal behind it, as a mirror does. An echo crystal only sends back.
    if (reflector.reflects === 'echo') return false;
    const { face, lightRadius } = reflector;
    const startHeight = heightOver(start, position, face);
    const goalHeight = heightOver(goal, position, face);
    if (startHeight * goalHeight <= 0) return false;
    const share = startHeight / (startHeight + goalHeight);
    goal.addToRef(face.scaleToRef(-2 * goalHeight, scratch), out);
    Vector3.LerpToRef(start, out, share, out);
    return Vector3.Distance(out, position) < lightRadius * 0.9;
  }
  const radius = reflector.radius * CRYSTAL_CORE;
  unitBetween(position, start, toStart);
  unitBetween(position, goal, toGoal);
  toStart.addToRef(toGoal, bisector);
  if (bisector.lengthSquared() < 1e-3) return false;
  bisector.normalize();
  // The angles are equal where the normal halves them. A few rounds settle on that point.
  for (let i = 0; i < 6; i++) {
    position.addToRef(bisector.scaleToRef(radius, scratch), out);
    unitBetween(out, start, toStart);
    unitBetween(out, goal, toGoal);
    toStart.addToRef(toGoal, bisector);
    if (bisector.lengthSquared() < 1e-3) return false;
    bisector.normalize();
  }
  return true;
}

export interface Bank {
  reflector: Reflector;
  /** Angle between the straight line and the side the beam comes from, radians. */
  turn: number;
}

/** Ways to hit `goal` from `start` with one bounce, the most surprising side first. */
export function findBanks(
  world: World,
  start: Vector3,
  goal: Vector3,
  maxLength: number,
  radius: number,
): Bank[] {
  const banks: Bank[] = [];
  const gap = Vector3.Distance(start, goal);
  Vector3.LerpToRef(start, goal, 0.5, middle);
  const candidates: Reflector[] = world.obstacles
    .near(middle, Math.min(gap * 0.5 + 250, 900))
    .filter(isReflectiveObstacle)
    .sort((a, b) => detour(a, start, goal) - detour(b, start, goal))
    .slice(0, 28);
  for (const entity of world.entities) {
    if (entity.isAlive && isMirror(entity)) candidates.push(entity);
  }
  for (const reflector of candidates) {
    if (detour(reflector, start, goal) > maxLength) continue;
    if (!bouncePointToRef(reflector, start, goal, bounce)) continue;
    bounce.subtractToRef(start, aim);
    const query = { length: maxLength, bounces: 1, radius };
    traceLight(world, start, aim, query, trial);
    const [first, second] = trial.legs;
    if (trial.bouncedOff[0] !== reflector || trial.count < 2 || !first || !second) continue;
    second.direction.scaleToRef(second.length, end).addInPlace(second.origin);
    closestOnSegmentToRef(goal, second.origin, end, nearest);
    if (Vector3.Distance(nearest, goal) > 5) continue;
    unitBetween(start, goal, toGoal);
    banks.push({ reflector, turn: Math.acos(clampUnit(Vector3.Dot(toGoal, second.direction))) });
  }
  return banks.sort((a, b) => b.turn - a.turn);
}

/** True when light goes from one point to the other without meeting a crystal or a planet. */
export function isInTheClear(world: World, start: Vector3, goal: Vector3): boolean {
  from.copyFrom(start);
  goal.subtractToRef(start, way);
  const distance = way.length();
  if (distance < 1) return true;
  way.scaleInPlace(1 / distance);
  meet(world, distance, null, null);
  return met.distance >= distance - 1;
}

/**
 * A laser shot of the player that hit a crystal or mirror goes on in its new direction, a
 * little weaker each time.
 */
export function bounceShot(
  world: World,
  reflector: Reflector,
  point: Vector3,
  surfaceNormal: Vector3,
  direction: Vector3,
  amount: number,
  sourceId: number,
): void {
  const { player } = world;
  if (sourceId === 0 || sourceId !== player?.id) return;
  const weapon = player.loadout.primary;
  const left = amount * BOUNCE_KEEPS;
  if (weapon.damageKind !== 'laser' || left < weapon.damage * SPENT_BELOW) return;
  const course = direction.clone();
  throwBack(reflector, surfaceNormal, course);
  const start = point.add(course.scale(weapon.radius + 1));
  world.projectiles.fire(weapon, 'player', sourceId, start, course.scale(weapon.speed), left);
}

/** Turns `course` as the reflector does. */
function throwBack(reflector: Reflector, surfaceNormal: Vector3, course: Vector3): void {
  if ('reflects' in reflector && reflector.reflects === 'echo') {
    course.scaleInPlace(-1);
    return;
  }
  const into = 2 * Vector3.Dot(course, surfaceNormal);
  course.addInPlaceFromFloats(
    -surfaceNormal.x * into,
    -surfaceNormal.y * into,
    -surfaceNormal.z * into,
  );
  course.normalize();
}

/** Finds what the light from `from` along `way` meets first and writes it to `met`. */
function meet(world: World, reach: number, last: Reflector | null, target: Entity | null): void {
  met.reflector = null;
  met.isTarget = false;
  met.distance = reach;
  from.addToRef(way.scaleToRef(reach, scratch), end);
  for (const body of world.bodies) {
    const t = sweepSphere(from, end, body.position, body.radius, normal);
    if (t >= 0) met.distance = Math.min(met.distance, t * reach);
  }
  if (target?.isAlive) {
    const t = sweepSphere(from, end, target.position, target.boundingRadius * 0.7, normal);
    if (t >= 0 && t * reach < met.distance) {
      met.distance = t * reach;
      met.isTarget = true;
    }
  }
  for (const entity of world.entities) {
    if (entity !== last && entity.isAlive && isMirror(entity)) meetMirror(entity, reach);
  }
  for (let done = 0; done < met.distance; done += STRIDE) {
    const stride = Math.min(STRIDE, reach - done);
    from.addToRef(way.scaleToRef(done, scratch), pieceStart);
    from.addToRef(way.scaleToRef(done + stride, scratch), pieceEnd);
    Vector3.LerpToRef(pieceStart, pieceEnd, 0.5, pieceMiddle);
    for (const obstacle of world.obstacles.near(pieceMiddle, stride / 2)) {
      if (obstacle === last || !isReflectiveObstacle(obstacle)) continue;
      const radius = obstacle.radius * CRYSTAL_CORE;
      // Light that starts inside a crystal leaves it, or a sniper close to one could not shoot.
      if (Vector3.DistanceSquared(from, obstacle.position) < radius * radius) continue;
      const t = sweepSphere(pieceStart, pieceEnd, obstacle.position, radius, normal);
      if (t >= 0) keepNearest(done + t * stride, obstacle);
    }
  }
}

function meetMirror(mirror: MirrorBody, reach: number): void {
  if (mirror.reflects === 'echo') {
    const t = sweepSphere(from, end, mirror.position, mirror.lightRadius, normal);
    if (t > 0) keepNearest(t * reach, mirror);
    return;
  }
  const speed = Vector3.Dot(way, mirror.face);
  if (Math.abs(speed) < 1e-3) return;
  const distance = -heightOver(from, mirror.position, mirror.face) / speed;
  if (distance <= 0.5 || distance >= met.distance) return;
  from.addToRef(way.scaleToRef(distance, scratch), nearest);
  if (Vector3.Distance(nearest, mirror.position) > mirror.lightRadius) return;
  mirror.face.scaleToRef(speed > 0 ? -1 : 1, normal);
  keepNearest(distance, mirror);
}

function keepNearest(distance: number, reflector: Reflector): void {
  if (distance >= met.distance) return;
  met.distance = distance;
  met.reflector = reflector;
  met.isTarget = false;
  met.normal.copyFrom(normal);
}

function heightOver(point: Vector3, onPlane: Vector3, planeNormal: Vector3): number {
  return (
    (point.x - onPlane.x) * planeNormal.x +
    (point.y - onPlane.y) * planeNormal.y +
    (point.z - onPlane.z) * planeNormal.z
  );
}

function detour({ position }: Reflector, start: Vector3, goal: Vector3): number {
  return Vector3.Distance(position, start) + Vector3.Distance(position, goal);
}

function unitBetween(a: Vector3, b: Vector3, out: Vector3): Vector3 {
  return b.subtractToRef(a, out).normalize();
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(-1, value));
}

const met = {
  reflector: null as Reflector | null,
  distance: 0,
  isTarget: false,
  normal: new Vector3(),
};
const trial = new LightPath();
const from = new Vector3();
const way = new Vector3();
const end = new Vector3();
const normal = new Vector3();
const scratch = new Vector3();
const nearest = new Vector3();
const middle = new Vector3();
const bounce = new Vector3();
const aim = new Vector3();
const toStart = new Vector3();
const toGoal = new Vector3();
const bisector = new Vector3();
const pieceStart = new Vector3();
const pieceEnd = new Vector3();
const pieceMiddle = new Vector3();
