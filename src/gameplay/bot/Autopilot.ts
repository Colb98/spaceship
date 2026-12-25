import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';
import { PartState, SHIP_PARTS } from '@/contracts/parts';
import type { TelegraphShape } from '@/contracts/telegraph';

import { leadPointToRef } from '../ballistics';
import { closestOnSegmentToRef, Contact, sweepShapes } from '../collision';
import { Boss } from '../enemies/Boss';
import { Leech } from '../enemies/Leech';
import type { Entity } from '../Entity';
import {
  clamp,
  dampFactor,
  forwardToRef,
  lookRotationToRef,
  rightToRef,
  rotateToRef,
  rotationErrorToRef,
  upToRef,
} from '../mathUtils';
import type { Mission } from '../Mission';
import type { PlayerShip } from '../PlayerShip';
import { Station } from '../Station';
import type { World } from '../World';

/** Fastest hand movement of the bot, radians of aim per second. */
const HAND_SPEED = 3.2;
/** Nobody reacts at once, and neither does the bot. */
const REACTION_SECONDS = 0.4;

/**
 * Plays missions through the same commands as a person, so tests can tell whether every
 * mission can be won. It flies decently, not perfectly: limited hand speed, no knowledge
 * beyond what the HUD shows.
 */
export class Autopilot {
  private readonly command = createPilotCommand();
  private breakAway = 0;
  private readonly breakDirection = new Vector3();
  private waypointTime = 0;
  private carryTime = 0;
  /** Unsteady hand: the aim wanders around the target like that of a person. */
  private readonly tremor = new Vector3();

  constructor(
    private readonly mission: Mission,
    /** 0 = clumsy, 1 = good. Scales reaction to warnings and the aim. */
    private readonly skill = 0.7,
  ) {}

  read(dt: number): Readonly<PilotCommand> {
    const { mission, command } = this;
    const { world, player } = mission;
    Object.assign(command, createPilotCommand());
    if (!player.isAlive || player.docking) return command;

    const threat = this.findThreat(world, player);
    const service = this.neededService(world, player);
    const target = service ? null : this.chooseTarget(world, player);

    if (service) this.dockAt(player, service);
    else if (target instanceof Boss && target.lane) this.enterLane(player, target, target.lane);
    else if (target) this.fight(world, player, target, dt);
    else this.travel(player, dt);

    if (threat) this.escape(player, threat);
    // A roll shakes off whatever clings to the hull.
    const isCarrying = world.entities.some(
      (entity) => entity instanceof Leech && entity.isAttached,
    );
    this.carryTime = isCarrying ? this.carryTime + dt : 0;
    if (this.carryTime > REACTION_SECONDS) command.dodge = true;
    this.avoidRocks(world, player);
    this.look(player, dt);
    command.repairKit = player.repairKits > 0 && this.isBadlyHurt(player);
    return command;
  }

  private isBadlyHurt(player: PlayerShip): boolean {
    return (
      player.parts.stateOf('hull') >= PartState.Critical ||
      SHIP_PARTS.filter((part) => player.parts.stateOf(part) === PartState.Broken).length >= 2
    );
  }

  private neededService(world: World, player: PlayerShip): Station | null {
    const broken = SHIP_PARTS.filter((part) => player.parts.stateOf(part) >= PartState.Critical);
    const wants =
      player.parts.stateOf('hull') >= PartState.Critical || broken.length >= 3
        ? 'repair'
        : player.flight.fuel < 8
          ? 'fuel'
          : null;
    const mustReturn = this.mission.markers.length > 0 && this.isOnlyGoalAStation(world);
    let nearest: Station | null = null;
    for (const entity of world.entities) {
      if (!(entity instanceof Station) || !entity.isAlive) continue;
      if (!mustReturn && entity.service !== wants) continue;
      if (
        !nearest ||
        Vector3.DistanceSquared(entity.position, player.position) <
          Vector3.DistanceSquared(nearest.position, player.position)
      ) {
        nearest = entity;
      }
    }
    return nearest;
  }

  private isOnlyGoalAStation(world: World): boolean {
    return (
      this.mission.markers.every(({ kind }) => kind === 'station') &&
      this.mission.def.kind === 'patrol' &&
      !world.entities.some((entity) => entity.faction === 'alien')
    );
  }

  private chooseTarget(world: World, player: PlayerShip): Entity | null {
    let best: Entity | null = null;
    let bestScore = Infinity;
    for (const entity of world.entities) {
      if (entity.faction !== 'alien' || !entity.isAlive) continue;
      const gap = Vector3.Distance(entity.position, player.position) - entity.boundingRadius;
      const distance = entity.boundingRadius > 40 ? Math.max(0, gap - 500) : gap;
      // Clear the small ships that press hard, but keep working on the big one.
      const isBusyWithEscort = Math.sin(world.time * 0.45) > 0.6;
      const score = distance + (entity.boundingRadius > 40 && isBusyWithEscort ? 1500 : 0);
      if (score >= bestScore) continue;
      bestScore = score;
      best = entity;
    }
    return best;
  }

  /** The part of a large ship worth shooting at, or its centre. */
  private aimAt(target: Entity, player: PlayerShip, out: Vector3): void {
    out.copyFrom(target.position);
    if (target.boundingRadius < 40) return;
    let best = Infinity;
    for (const shape of target.shapes) {
      if (shape.part === 'hull' || shape.part === 'door' || shape.kind !== 'sphere') continue;
      if (target.parts.stateOf(shape.part) === PartState.Broken) continue;
      if (target.parts.armourOf(shape.part) > 0.5) continue;
      rotateToRef(shape.center, target.rotation, zone).addInPlace(target.position);
      const isCore = shape.part === 'core';
      const distance = Vector3.Distance(zone, player.position) - (isCore ? 5000 : 0);
      if (distance >= best) continue;
      best = distance;
      out.copyFrom(zone);
    }
  }

  private fight(world: World, player: PlayerShip, target: Entity, dt: number): void {
    const { command } = this;
    this.aimAt(target, player, goal);
    const weapon = player.loadout.primary;
    if (!leadPointToRef(player.position, weapon.speed, goal, target.velocity, lead)) {
      lead.copyFrom(goal);
    }
    lead.subtractToRef(player.position, wanted);
    const distance = Math.max(wanted.length(), 1);
    this.unsteady(world, distance, dt);

    const isLarge = target.boundingRadius > 40;
    const keep = isLarge ? 330 : 130;
    this.breakAway -= dt;
    if (this.breakAway <= 0 && distance < keep) {
      this.breakAway = isLarge ? 3.4 : 1.1;
      wanted.scaleToRef(-1 / distance, this.breakDirection);
      const side = rightToRef(player.flight.heading, scratch);
      this.breakDirection.addInPlace(side.scaleInPlace(world.rng.chance(0.5) ? 1.2 : -1.2));
    }
    if (this.breakAway > 0) {
      wanted.copyFrom(this.breakDirection);
      command.throttle = 1;
      command.boost = isLarge && player.flight.fuel > 25;
      return;
    }
    wanted.scaleInPlace(1 / distance);
    forwardToRef(player.flight.aim, forward);
    const angle = Math.acos(clamp(Vector3.Dot(forward, wanted), -1, 1));
    const cone = 0.035 + (isLarge ? 8 : target.boundingRadius) / distance;
    command.firePrimary = angle < cone && distance < 1100 && !player.isOverheated;
    command.fireSecondary = player.targeting.lockProgress >= 1 && distance < 900 && angle < 0.25;
    command.throttle = distance > 420 ? 1 : player.flight.throttle > 0.45 ? -1 : 0;
    command.boost = distance > 1500 && angle < 0.3 && player.flight.fuel > 25;
    command.nextTarget = player.targetId !== target.id && world.rng.chance(0.05);
    command.strafe = !isLarge ? 0 : Math.sin(world.time * 0.7) > 0 ? 1 : -1;
    const near = world.entities.filter(
      (entity) =>
        entity.faction === 'alien' &&
        Vector3.Distance(entity.position, player.position) < 400 + entity.boundingRadius,
    ).length;
    command.ability1 = near >= 3 && player.abilities[0]?.readiness === 1;
    command.ability2 = near >= 2 && player.abilities[1]?.readiness === 1;
  }

  private unsteady(world: World, distance: number, dt: number): void {
    const { tremor } = this;
    const strength = 0.036 * (1.4 - this.skill) * Math.sqrt(dt);
    tremor.scaleInPlace(1 - dampFactor(0.45, dt));
    tremor.addInPlaceFromFloats(
      world.rng.gaussian() * strength,
      world.rng.gaussian() * strength,
      world.rng.gaussian() * strength,
    );
    // Aiming at something large and slow is easier, up close most of all.
    const reach = Math.min(distance, 420);
    wanted.addInPlaceFromFloats(tremor.x * reach, tremor.y * reach, tremor.z * reach);
  }

  /** Lines up with the way to a hidden weak spot, then flies in and shoots. */
  private enterLane(player: PlayerShip, boss: Boss, lane: { from: Vector3; to: Vector3 }): void {
    const { command } = this;
    closestOnSegmentToRef(player.position, lane.from, lane.to, axisPoint);
    const isLinedUp = Vector3.Distance(axisPoint, player.position) < 22;
    const isTooClose = Vector3.Distance(player.position, lane.to) < 120;
    if (isLinedUp && !isTooClose) {
      lane.to.subtractToRef(player.position, wanted);
      forwardToRef(player.flight.aim, forward);
      const angle = Math.acos(clamp(Vector3.Dot(forward, wanted) / wanted.length(), -1, 1));
      command.firePrimary = angle < 0.05 && !player.isOverheated;
      command.fireSecondary = angle < 0.05 && player.targeting.lockProgress >= 1;
      command.throttle = player.flight.throttle > 0.12 ? -1 : 0;
      return;
    }
    lane.from.subtractToRef(player.position, wanted);
    const distance = Math.max(wanted.length(), 1);
    command.throttle = distance > 260 ? 1 : player.flight.throttle > 0.3 ? -1 : 0;
    player.position.subtractToRef(boss.position, away);
    const gap = away.length() - boss.boundingRadius;
    if (gap < 260 && Vector3.Dot(away, wanted) < 0) {
      // The boss is in the way: go round, not through.
      wanted.scaleInPlace(1 / distance).addInPlace(away.normalize().scaleInPlace(1.5));
    }
  }

  private travel(player: PlayerShip, dt: number): void {
    const { command } = this;
    const marker = this.mission.markers.find(({ kind }) => kind !== 'station');
    if (!marker) {
      forwardToRef(player.flight.heading, wanted);
      command.throttle = player.flight.throttle > 0.4 ? -1 : 0;
      this.waypointTime = 0;
      return;
    }
    this.waypointTime += dt;
    const place = marker.target instanceof Vector3 ? marker.target : marker.target.position;
    place.subtractToRef(player.position, wanted);
    const distance = wanted.length();
    command.throttle = distance > 250 ? 1 : -0.5;
    command.boost = distance > 1200 && player.flight.fuel > 40;
    // Circling a waypoint at full speed happens to people too: slow down when it takes long.
    if (this.waypointTime > 40) command.throttle = player.flight.throttle > 0.35 ? -1 : 0;
    if (distance < 200) this.waypointTime = 0;
  }

  private dockAt(player: PlayerShip, station: Station): void {
    const { command } = this;
    station.dockPosition.subtractToRef(player.position, wanted);
    const distance = wanted.length();
    // Come in over the open lane in front of the bay.
    if (distance > 200) {
      rotateToRef(scratch.set(0, 0, 240), station.dockRotation, scratch);
      wanted.addInPlace(scratch);
    }
    command.throttle = distance > 500 ? 1 : player.flight.throttle > 0.5 ? -1 : 0;
    command.boost = distance > 1300 && player.flight.fuel > 20;
    command.interact = player.dockable === station;
  }

  /** The most urgent warning whose volume the ship is in or about to enter. */
  private findThreat(world: World, player: PlayerShip): TelegraphShape | null {
    let threat: TelegraphShape | null = null;
    let soonest = Infinity;
    for (const { shape, landsAt, ownerId } of world.telegraphs.active) {
      if (world.entity(ownerId)?.faction === 'player') continue;
      const left = landsAt - world.time;
      if (left > 0.5 + this.skill * 0.9 || left >= soonest) continue;
      future.copyFrom(player.velocity).scaleInPlace(left).addInPlace(player.position);
      if (depthInside(shape, future) < -12 && depthInside(shape, player.position) < -12) continue;
      soonest = left;
      threat = shape;
    }
    return threat;
  }

  private escape(player: PlayerShip, shape: TelegraphShape): void {
    const { command } = this;
    nearestAxisPointToRef(shape, player.position, axisPoint);
    player.position.subtractToRef(axisPoint, away);
    if (away.lengthSquared() < 1) upToRef(player.flight.heading, away);
    away.normalize();
    rightToRef(player.flight.heading, scratch);
    const side = Vector3.Dot(away, scratch);
    command.strafe = side >= 0 ? 1 : -1;
    command.dodge = player.flight.dodgeCooldown <= 0 && Math.abs(side) > 0.25;
    wanted.normalize().addInPlace(away.scaleInPlace(1.6));
    command.throttle = 1;
    command.boost = shape.kind === 'sphere' && player.flight.fuel > 5;
  }

  private avoidRocks(world: World, player: PlayerShip): void {
    const speed = player.velocity.length();
    future.copyFrom(player.velocity).scaleInPlace(1.4).addInPlace(player.position);
    const rock = world.obstacles.sweep(player.position, future, 12, contact);
    if (rock) {
      nearestOnPath(player.position, future, rock.position, axisPoint);
      axisPoint.subtractInPlace(rock.position);
      if (axisPoint.lengthSquared() < 1) upToRef(player.flight.heading, axisPoint);
      wanted.normalize().addInPlace(axisPoint.normalize().scaleInPlace(2.4));
      if (contact.distance < 0.5 && speed > 80) this.command.throttle = -1;
      this.command.boost = false;
    }
    for (const body of world.bodies) {
      player.position.subtractToRef(body.position, axisPoint);
      const height = axisPoint.length() - body.radius;
      if (height > speed * 3) continue;
      wanted.normalize().addInPlace(axisPoint.normalize().scaleInPlace(2));
    }
    // Hulls of stations and warships are solid too.
    for (const entity of world.entities) {
      if (entity === player || !entity.isAlive || entity.boundingRadius < 40) continue;
      const reach = entity.boundingRadius + speed * 1.6 + 30;
      if (Vector3.DistanceSquared(entity.position, player.position) > reach * reach) continue;
      // Judge the way relative to the hull, which moves too.
      future.copyFrom(player.velocity).subtractInPlace(entity.velocity);
      future.scaleInPlace(1.5).addInPlace(player.position);
      if (!sweepShapes(player.position, future, 13, entity.shapes, entity, contact)) continue;
      this.command.boost = false;
      if (contact.distance < 0.7 && speed > 60) this.command.throttle = -1;
      wanted.normalize().addInPlace(contact.normal.scaleInPlace(3));
      // Slide along the wall towards the outside instead of stopping in front of it.
      player.position.subtractToRef(entity.position, away).normalize();
      wanted.addInPlace(away);
    }
  }

  /** Moves the mouse towards `wanted`, no faster than a hand can. */
  private look(player: PlayerShip, dt: number): void {
    if (wanted.lengthSquared() < 1e-6) return;
    lookRotationToRef(wanted.normalize(), upToRef(player.flight.aim, up), attitude);
    rotationErrorToRef(player.flight.aim, attitude, turn);
    const limit = HAND_SPEED * dt;
    const gain = 0.12 + this.skill * 0.12;
    this.command.aimYaw = clamp(turn.y * gain, -limit, limit);
    this.command.aimPitch = clamp(-turn.x * gain, -limit, limit);
  }
}

/** Metres inside the shape, negative outside. */
function depthInside(shape: TelegraphShape, point: Vector3): number {
  nearestAxisPointToRef(shape, point, axisPoint);
  const distance = Vector3.Distance(axisPoint, point);
  if (shape.kind === 'cone') {
    return Vector3.Distance(shape.origin, axisPoint) * Math.tan(shape.halfAngle) - distance;
  }
  return shape.radius - distance;
}

function nearestAxisPointToRef(shape: TelegraphShape, point: Vector3, out: Vector3): void {
  if (shape.kind === 'sphere') {
    out.copyFrom(shape.center);
    return;
  }
  shape.direction.scaleToRef(shape.length, end).addInPlace(shape.origin);
  closestOnSegmentToRef(point, shape.origin, end, out);
}

function nearestOnPath(from: Vector3, to: Vector3, point: Vector3, out: Vector3): void {
  closestOnSegmentToRef(point, from, to, out);
}

const goal = new Vector3();
const lead = new Vector3();
const zone = new Vector3();
const wanted = new Vector3();
const forward = new Vector3();
const scratch = new Vector3();
const future = new Vector3();
const axisPoint = new Vector3();
const away = new Vector3();
const up = new Vector3();
const turn = new Vector3();
const end = new Vector3();
const attitude = new Quaternion();
const contact = new Contact();
