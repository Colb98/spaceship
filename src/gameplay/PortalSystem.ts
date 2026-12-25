import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { TelegraphShape } from '@/contracts/telegraph';

import { leadPointToRef } from './ballistics';
import type { Entity } from './Entity';
import { clamp, forwardToRef, lookRotationToRef, rotateToRef, unrotateToRef } from './mathUtils';
import type { PlayerShip } from './PlayerShip';
import type { Projectile } from './ProjectileSystem';
import type { World } from './World';

export type BeamShape = Extract<TelegraphShape, { kind: 'beam' }>;

/** Selects the look: a built ring, a crack in space, or a hole torn by the Riftweaver. */
export type PortalKind = 'gate' | 'rift' | 'thread';

/**
 * One of the two openings of a portal. Whatever flies into it along local +Z leaves the other
 * mouth along that one's +Z, and the other way round: space is simply glued together there.
 */
export interface PortalMouth {
  readonly position: Vector3;
  readonly rotation: Quaternion;
}

export interface PortalPlan {
  kind: PortalKind;
  /** Places and directions of travel: into the first mouth along `forward`, out of the second. */
  mouths: readonly [MouthPlan, MouthPlan];
  /** Metres. 30 to 45 for something a ship should fly through. */
  radius: number;
  /** Who holds it open, 0 for nobody. It closes when the owner dies. */
  ownerId?: number;
  /** Seconds until something can pass: the ring is already visible meanwhile. */
  opening?: number;
  /** Seconds it stays open afterwards. Without it the portal lasts until it is closed. */
  lifetime?: number;
}

export interface MouthPlan {
  position: Vector3;
  forward: Vector3;
}

/** A pair of mouths. Owners may move the mouths while it is open. */
export class Portal {
  id = 0;
  readonly kind: PortalKind;
  readonly mouths: readonly [PortalMouth, PortalMouth];
  readonly radius: number;
  readonly ownerId: number;
  /** Simulation times between which things can pass. */
  opensAt = 0;
  closesAt = Infinity;
  /** Closed by a lock but still there: draw the ring with a dark, still surface. */
  isShut = false;
  /**
   * Shots of the player that come out near this point are bent onto it, for a weak spot that
   * is meant to be hit through the portal. Follows the vector as its owner moves it.
   */
  focus: Vector3 | null = null;

  constructor(plan: PortalPlan) {
    this.kind = plan.kind;
    this.radius = plan.radius;
    this.ownerId = plan.ownerId ?? 0;
    this.mouths = [createMouth(plan.mouths[0]), createMouth(plan.mouths[1])];
  }

  isOpen(time: number): boolean {
    return !this.isShut && time >= this.opensAt && time < this.closesAt;
  }
}

/** Where something goes through a portal. The system reuses one instance per query. */
export interface Crossing {
  portal: Portal;
  /** The mouth it enters; it leaves the other one. */
  from: PortalMouth;
  to: PortalMouth;
  /** Share of the way before the opening. */
  share: number;
}

/** Rocks keep to the way that was announced for them, see `Boulder`. */
const SELF_GUIDED = new Set(['boulder']);
/** Shots keep this distance from the plane they came out of, so they do not fall back in. */
const EXIT_GAP = 0.05;
/** Rather come from further out than cut through an opening at a flat angle. */
const FLAT_COSINE = 0.45;
/** The hull has to fit through, not only the middle of the ship. */
const SHIP_MARGIN = 5;
const MAX_LEGS = 7;
const GUIDE_ANGLE = 0.075;
const FOCUS_ANGLE = 0.5;
const GUIDE_RANGE = 1200;
/** A missile that is flying at a portal goes through before it looks for its target. */
const MISSILE_LOOK_AHEAD = 900;

/**
 * Pairs of openings in space. Ships, shots, missiles and beams that enter one come out of the
 * other with their course turned accordingly.
 */
export class PortalSystem {
  /** All portals, those that are still opening included. */
  readonly active: Portal[] = [];

  open(world: World, plan: PortalPlan): Portal {
    const portal = new Portal(plan);
    portal.id = world.takeId();
    portal.opensAt = world.time + (plan.opening ?? 0);
    portal.closesAt = portal.opensAt + (plan.lifetime ?? Infinity);
    this.active.push(portal);
    world.events.emit('portalOpened', { portalId: portal.id });
    return portal;
  }

  find(id: number): Portal | undefined {
    return this.active.find((portal) => portal.id === id);
  }

  close(world: World, portal: Portal): void {
    const index = this.active.indexOf(portal);
    if (index < 0) return;
    this.active.splice(index, 1);
    world.events.emit('portalClosed', { portalId: portal.id });
  }

  closeOwned(world: World, ownerId: number): void {
    for (const portal of [...this.active]) {
      if (portal.ownerId === ownerId) this.close(world, portal);
    }
  }

  step(world: World): void {
    if (this.active.length === 0) return;
    for (const portal of [...this.active]) {
      const isOrphan = portal.ownerId !== 0 && !world.entity(portal.ownerId)?.isAlive;
      if (isOrphan || world.time >= portal.closesAt) this.close(world, portal);
    }
  }

  /**
   * First opening that the way from `start` to `end` leads through, or null. Read the result
   * before the next call.
   */
  cross(world: World, start: Vector3, end: Vector3, margin = 0): Crossing | null {
    let best = Infinity;
    for (const portal of this.active) {
      if (!portal.isOpen(world.time)) continue;
      const [first, second] = portal.mouths;
      for (let i = 0; i < 2; i++) {
        const from = i === 0 ? first : second;
        start.subtractToRef(from.position, localStart);
        end.subtractToRef(from.position, localEnd);
        unrotateToRef(localStart, from.rotation, localStart);
        unrotateToRef(localEnd, from.rotation, localEnd);
        if (localStart.z > 0 === localEnd.z > 0) continue;
        const share = localStart.z / (localStart.z - localEnd.z);
        if (share >= best) continue;
        const x = localStart.x + (localEnd.x - localStart.x) * share;
        const y = localStart.y + (localEnd.y - localStart.y) * share;
        if (Math.hypot(x, y) > portal.radius - margin) continue;
        best = share;
        crossing.portal = portal;
        crossing.from = from;
        crossing.to = i === 0 ? second : first;
        crossing.share = share;
      }
    }
    return best === Infinity ? null : crossing;
  }

  /** Takes a ship through if its last step led into a mouth. Large hulls do not fit. */
  carry(world: World, entity: Entity): void {
    if (this.active.length === 0 || !entity.isAlive || SELF_GUIDED.has(entity.kind)) return;
    const passage = this.cross(world, entity.previousPosition, entity.position, SHIP_MARGIN);
    if (!passage || entity.boundingRadius > passage.portal.radius * 0.7) return;
    const { portal, from, to } = passage;
    const turn = turnBetween(from, to, new Quaternion());
    const entry = entity.position.clone();
    // The state before the step moves along, so views see one continuous flight.
    carryPointToRef(from, to, entity.previousPosition, entity.previousPosition);
    carryPointToRef(from, to, entity.position, entity.position);
    rotateToRef(entity.velocity, turn, entity.velocity);
    turn.multiplyToRef(entity.rotation, entity.rotation);
    turn.multiplyToRef(entity.previousRotation, entity.previousRotation);
    if (entity === world.player) turnPilot(world.player, turn);
    world.events.emit('portalPassed', {
      entityId: entity.id,
      portalId: portal.id,
      from: entry,
      to: entity.position.clone(),
      turn,
    });
  }

  /** The same for a shot: call it after it moved. True when it came out somewhere else. */
  carryShot(world: World, shot: Projectile): boolean {
    if (this.active.length === 0) return false;
    const passage = this.cross(world, shot.previousPosition, shot.position);
    if (!passage) return false;
    const { portal, from, to } = passage;
    turnBetween(from, to, shotTurn);
    Vector3.LerpToRef(shot.previousPosition, shot.position, passage.share, entryPoint);
    // Something in front of the opening stops the shot before it gets there.
    if (world.sweep(shot.previousPosition, entryPoint, shot.weapon.radius, shot.faction)) {
      return false;
    }
    carryPointToRef(from, to, entryPoint, shot.previousPosition);
    carryPointToRef(from, to, shot.position, shot.position);
    rotateToRef(shot.velocity, shotTurn, shot.velocity);
    // Just past the opening, whatever rounding says.
    const speed = Math.max(shot.velocity.length(), 1e-3);
    shot.previousPosition.addInPlace(shot.velocity.scaleToRef(EXIT_GAP / speed, scratch));
    shot.position.addInPlace(scratch);
    shot.hops++;
    if (shot.faction === 'player') guide(world, portal, shot, speed);
    world.events.emit('shotWarped', {
      portalId: portal.id,
      faction: shot.faction,
      from: entryPoint.clone(),
      to: shot.previousPosition.clone(),
      direction: shot.velocity.scale(1 / speed),
    });
    return true;
  }

  /** True while a missile should keep its course because a mouth lies right ahead. */
  isHeadedIn(world: World, position: Vector3, velocity: Vector3): boolean {
    if (this.active.length === 0) return false;
    const speed = Math.max(velocity.length(), 1e-3);
    velocity.scaleToRef(MISSILE_LOOK_AHEAD / speed, scratch).addInPlace(position);
    return this.cross(world, position, scratch) !== null;
  }

  /** The straight pieces of a beam on its way through all portals it meets. */
  fold(world: World, beam: Readonly<BeamShape>): BeamShape[] {
    const legs: BeamShape[] = [];
    let left = beam.length;
    const origin = beam.origin.clone();
    const direction = beam.direction.normalizeToNew();
    while (legs.length < MAX_LEGS && left > 1) {
      const end = origin.add(direction.scale(left));
      const passage = this.cross(world, origin, end);
      const length = passage ? left * passage.share : left;
      legs.push({
        kind: 'beam',
        origin: origin.clone(),
        direction: direction.clone(),
        length,
        radius: beam.radius,
      });
      if (!passage) break;
      left -= length;
      const { from, to } = passage;
      origin.addInPlace(direction.scaleToRef(length, scratch));
      carryPointToRef(from, to, origin, origin);
      rotateToRef(direction, turnBetween(from, to, shotTurn), direction);
      origin.addInPlace(direction.scaleToRef(EXIT_GAP, scratch));
    }
    return legs;
  }

  /**
   * The better way from one place to another: the mouth to fly into when that is shorter than
   * the straight line, or null.
   */
  shortcut(
    world: World,
    from: Vector3,
    to: Vector3,
  ): { portal: Portal; entry: PortalMouth } | null {
    let best = Vector3.Distance(from, to) * 0.8;
    let found: { portal: Portal; entry: PortalMouth } | null = null;
    for (const portal of this.active) {
      if (!portal.isOpen(world.time)) continue;
      const [first, second] = portal.mouths;
      for (const [entry, exit] of [
        [first, second],
        [second, first],
      ] as const) {
        const length = Vector3.Distance(from, entry.position) + Vector3.Distance(exit.position, to);
        if (length >= best) continue;
        best = length;
        found = { portal, entry };
      }
    }
    return found;
  }
}

/** Rotation from the frame of one mouth to that of the other. */
function turnBetween(from: PortalMouth, to: PortalMouth, out: Quaternion): Quaternion {
  inverse.set(-from.rotation.x, -from.rotation.y, -from.rotation.z, from.rotation.w);
  return to.rotation.multiplyToRef(inverse, out).normalize();
}

/** Where a point next to one mouth lies in the space behind the other. */
export function carryPointToRef(
  from: PortalMouth,
  to: PortalMouth,
  point: Vector3,
  out: Vector3,
): Vector3 {
  point.subtractToRef(from.position, out);
  unrotateToRef(out, from.rotation, out);
  rotateToRef(out, to.rotation, out);
  return out.addInPlace(to.position);
}

/** The mouth around a place, if there is one. */
export function mouthAt(
  world: World,
  place: Vector3,
  within = 1,
): { portal: Portal; mouth: PortalMouth } | null {
  for (const portal of world.portals.active) {
    for (const mouth of portal.mouths) {
      if (Vector3.DistanceSquared(mouth.position, place) < within * within)
        return { portal, mouth };
    }
  }
  return null;
}

/** The other mouth of a pair. */
export function partnerOf(portal: Portal, mouth: PortalMouth): PortalMouth {
  return portal.mouths[0] === mouth ? portal.mouths[1] : portal.mouths[0];
}

/** Turns a mouth so that its direction of travel is `forward`, upright where possible. */
export function aimMouth(mouth: PortalMouth, forward: Vector3): void {
  lookRotationToRef(forward.normalizeToNew(), Vector3.UpReadOnly, mouth.rotation);
}

function createMouth({ position, forward }: MouthPlan): PortalMouth {
  const mouth = { position: position.clone(), rotation: new Quaternion() };
  aimMouth(mouth, forward);
  return mouth;
}

/** Aim and nose of the player live in the flight model and turn along with the ship. */
function turnPilot(player: PlayerShip, turn: Quaternion): void {
  const { flight, previousAim } = player;
  for (const attitude of [flight.aim, flight.heading, flight.rotation, previousAim]) {
    turn.multiplyToRef(attitude, attitude);
    attitude.normalize();
  }
  flight.position.copyFrom(player.position);
  flight.velocity.copyFrom(player.velocity);
}

/**
 * Nobody can lead a target through a portal by eye. Shots of the player that come out close to
 * the right course are bent onto it, like the aim assist does at the muzzle.
 */
function guide(world: World, portal: Portal, shot: Projectile, speed: number): void {
  shot.velocity.scaleToRef(1 / speed, course);
  const widest = portal.focus ? FOCUS_ANGLE : GUIDE_ANGLE;
  let best = widest;
  const consider = (point: Vector3): void => {
    point.subtractToRef(shot.position, scratch);
    const distance = Math.max(scratch.length(), 1);
    if (distance > GUIDE_RANGE) return;
    scratch.scaleInPlace(1 / distance);
    const angle = Math.acos(clamp(Vector3.Dot(scratch, course), -1, 1));
    if (angle >= best) return;
    best = angle;
    bent.copyFrom(scratch);
  };
  if (portal.focus) consider(portal.focus);
  else {
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.faction !== 'alien' || entity.boundingRadius > 40) continue;
      if (leadPointToRef(shot.position, speed, entity.position, entity.velocity, leadPoint)) {
        consider(leadPoint);
      }
    }
  }
  if (best < widest) bent.scaleToRef(speed, shot.velocity);
}

/**
 * Way through a round opening, from either side: straight for its middle, or first round to
 * the front of it when it is seen edge-on. Returns true once it is a straight run.
 */
export function steerThrough(mouth: PortalMouth, from: Vector3, out: Vector3): boolean {
  from.subtractToRef(mouth.position, entryPoint);
  const distance = Math.max(entryPoint.length(), 1);
  forwardToRef(mouth.rotation, course);
  const cosine = Vector3.Dot(entryPoint, course) / distance;
  const isStraight = Math.abs(cosine) > FLAT_COSINE;
  if (isStraight) mouth.position.subtractToRef(from, out);
  else {
    course.scaleToRef((cosine < 0 ? -1 : 1) * 320, out).addInPlace(mouth.position);
    out.subtractInPlace(from);
  }
  return isStraight;
}

/** Direction of travel of a mouth. */
export function mouthForward(mouth: PortalMouth): Vector3 {
  return forwardToRef(mouth.rotation, new Vector3());
}

const NO_MOUTH: PortalMouth = { position: Vector3.Zero(), rotation: Quaternion.Identity() };
const crossing: Crossing = {
  portal: new Portal({
    kind: 'gate',
    radius: 0,
    mouths: [
      { position: Vector3.Zero(), forward: Vector3.Forward() },
      { position: Vector3.Zero(), forward: Vector3.Forward() },
    ],
  }),
  from: NO_MOUTH,
  to: NO_MOUTH,
  share: 0,
};
const inverse = new Quaternion();
const shotTurn = new Quaternion();
const localStart = new Vector3();
const localEnd = new Vector3();
const entryPoint = new Vector3();
const scratch = new Vector3();
const course = new Vector3();
const bent = new Vector3();
const leadPoint = new Vector3();
