import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PilotCommand } from '@/contracts/command';

import { leadPointToRef } from './ballistics';
import type { AssistLevel } from './CombatDirector';
import type { Entity } from './Entity';
import { clamp, forwardToRef, smoothstep, unrotateToRef } from './mathUtils';
import type { PlayerShip } from './PlayerShip';
import { isHidden } from './Visibility';
import { hasWeakSpots, weakSpotsToRef } from './weakSpots';
import type { WeakSpot } from './weakSpots';
import type { World } from './World';

/** What the guns are about to hit: an enemy, or one part of a large one. */
export interface AimFocus {
  entity: Entity;
  /** Null for small enemies, which are shot as a whole. */
  part: string | null;
  /** Where to aim, so that shot and target meet. */
  readonly lead: Vector3;
  /** Where it is now. */
  readonly position: Vector3;
  /** Between the crosshair and `lead`, in radians. */
  angle: number;
  /** A shot fired now would be bent onto it, or hit it anyway. */
  isOnTarget: boolean;
}

/** The view sticks to a target within this angle around the crosshair, radians. */
const MAGNET_CONE = 0.13;
/** Nobody can follow what turns around the ship faster than this, radians per second. */
const FASTEST_PULL = 1.1;
/** Beyond this share of the way of a shot nothing is worth aiming at. */
const REACH = 0.95;
/** Seconds for which a target behind a rock is left alone before the next look. */
const BLOCKED_SECONDS = 0.12;

/**
 * Helps the pilot to hit. It picks what the crosshair is on, bends shots onto its course, lets the
 * view stick to it a little, and leaves everything else to the hand on the mouse. How much of it
 * there is depends on the difficulty and on the setting of the player.
 */
export class AimAssist {
  /** Null while nothing is near the crosshair. */
  focus: AimFocus | null = null;
  /** Factor on all help: 1 as designed, 0 for none. */
  strength = 1;

  private readonly own: Omit<AimFocus, 'entity' | 'part'> = {
    lead: new Vector3(),
    position: new Vector3(),
    angle: 0,
    isOnTarget: false,
  };
  private readonly spots: WeakSpot[] = [];
  /** Direction to the target at the last step, to follow its course. */
  private readonly lastWay = new Vector3();
  private lastKey = '';
  private blockedKey = '';
  private blockedUntil = 0;
  private lookAt = 0;

  /** Extra radius of shots at small ships, metres. */
  marginOf(world: World): number {
    return world.director.assist.margin * Math.min(this.strength, 1.5);
  }

  /** Finds the target closest to the crosshair. `eye` is the point the crosshair starts from. */
  search(world: World, ship: PlayerShip, eye: Vector3): void {
    const { primary } = ship.loadout;
    const forwardSpeed = Math.max(
      0,
      Vector3.Dot(ship.velocity, forwardToRef(ship.flight.heading, forward)),
    );
    const speed = primary.speed + forwardSpeed;
    const range = primary.speed * primary.life * REACH;
    forwardToRef(ship.flight.aim, forward);
    let best = MAGNET_CONE;
    const pick: { entity: Entity | null; part: string | null } = { entity: null, part: null };
    const consider = (owner: Entity, id: string | null, position: Vector3, size: number): void => {
      if (!leadPointToRef(eye, speed, position, owner.velocity, lead)) return;
      lead.subtractToRef(eye, way);
      const distance = way.length();
      if (distance > range || distance < 1) return;
      // To be on the edge of something large is as good as on the middle of something small.
      const angle = Math.max(
        0,
        Math.acos(clamp(Vector3.Dot(way, forward) / distance, -1, 1)) - (size * 0.5) / distance,
      );
      if (angle >= best) return;
      if (this.blockedUntil > world.time && keyOf(owner, id) === this.blockedKey) return;
      best = angle;
      pick.entity = owner;
      pick.part = id;
      this.own.lead.copyFrom(lead);
      this.own.position.copyFrom(position);
    };
    for (const other of world.entities) {
      if (!other.isAlive || other.faction !== 'alien' || other.isUntouchable) continue;
      // Shots cannot harm these at all.
      if ('priority' in other && other.priority === -Infinity) continue;
      if (Vector3.Distance(other.position, eye) > range + other.boundingRadius) continue;
      if (isHidden(world, other)) continue;
      if (!hasWeakSpots(other)) {
        consider(other, null, other.position, other.boundingRadius);
        continue;
      }
      for (const spot of weakSpotsToRef(other, this.spots)) {
        if (spot.isOpen) consider(other, spot.part, spot.position, spot.radius);
      }
    }
    this.focus = null;
    const { entity, part } = pick;
    if (!entity) return;
    const key = keyOf(entity, part);
    if (world.time >= this.lookAt) {
      this.lookAt = world.time + BLOCKED_SECONDS / 2;
      if (this.isBlocked(world, eye, entity, part)) {
        this.blockedKey = key;
        this.blockedUntil = world.time + BLOCKED_SECONDS;
        return;
      }
    }
    this.own.angle = best;
    this.own.isOnTarget = best < Math.max(this.coneOf(world.director.assist), 0.008);
    this.focus = Object.assign(this.own, { entity, part });
  }

  /**
   * Lets the view follow the target it is on, and slows the hand down a little where it would
   * slip off. Changes `command`, which belongs to the caller.
   */
  steer(world: World, ship: PlayerShip, eye: Vector3, command: PilotCommand, dt: number): void {
    const { focus, lastWay } = this;
    const { pull, friction } = world.director.assist;
    const key = focus ? keyOf(focus.entity, focus.part) : '';
    const isKnown = key !== '' && key === this.lastKey;
    this.lastKey = key;
    if (!focus) return;
    focus.lead.subtractToRef(eye, way).normalize();
    unrotateToRef(way, ship.flight.aim, local);
    unrotateToRef(lastWay, ship.flight.aim, before);
    lastWay.copyFrom(way);
    if (!isKnown || local.z <= 0.5 || before.z <= 0.5) return;

    const near = 1 - smoothstep(MAGNET_CONE * 0.35, MAGNET_CONE, focus.angle);
    const strength = Math.min(this.strength, 1.6);
    const yaw = Math.atan2(local.x, local.z);
    const pitch = Math.atan2(local.y, local.z);
    const yawRate = (yaw - Math.atan2(before.x, before.z)) / dt;
    const pitchRate = (pitch - Math.atan2(before.y, before.z)) / dt;
    const calm = 1 - smoothstep(FASTEST_PULL * 0.6, FASTEST_PULL, Math.hypot(yawRate, pitchRate));
    // Only what leads away from the target gets heavier; the way to it stays quick.
    const slips = command.aimYaw * yaw + command.aimPitch * pitch < 0;
    if (slips) {
      const grip = 1 - Math.min(0.75, friction * strength) * near;
      command.aimYaw *= grip;
      command.aimPitch *= grip;
    }
    const follow = Math.min(0.9, pull * strength) * near * calm * dt;
    command.aimYaw += yawRate * follow;
    command.aimPitch += pitchRate * follow;
  }

  /** Bends a shot onto the interception course of the focus. */
  bend(world: World, origin: Vector3, speed: number, shot: Vector3): void {
    const { focus } = this;
    if (!focus?.entity.isAlive) return;
    const cone = this.coneOf(world.director.assist);
    if (cone <= 0 || focus.angle > cone) return;
    const { position, entity } = focus;
    if (!leadPointToRef(origin, speed, position, entity.velocity, lead)) return;
    lead.subtractToRef(origin, shot).normalize();
  }

  private coneOf({ cone }: AssistLevel): number {
    return cone * Math.min(this.strength, 2.5);
  }

  /** Rocks, planets, domes and the hull of the enemy itself may be in the way. */
  private isBlocked(world: World, eye: Vector3, entity: Entity, part: string | null): boolean {
    const { position } = this.own;
    const hit = world.sweep(eye, position, 0.3, 'player');
    if (!hit || (hit.entity === entity && (part === null || hit.contact.part === part))) {
      return false;
    }
    // Something else that can be shot is no wall: whoever aims there wants to shoot.
    if (hit.entity && hit.entity !== entity) return hit.entity.boundingRadius > 25;
    return Vector3.Distance(hit.contact.point, position) > 12;
  }
}

const keyOf = (entity: Entity, part: string | null): string => `${String(entity.id)}/${part ?? ''}`;

const forward = new Vector3();
const lead = new Vector3();
const way = new Vector3();
const local = new Vector3();
const before = new Vector3();
