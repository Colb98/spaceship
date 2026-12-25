import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';
import { PartState, SHIP_PARTS } from '@/contracts/parts';
import type { TelegraphShape } from '@/contracts/telegraph';
import { STEP_SECONDS } from '@/core/FixedLoop';

import { leadPointToRef } from '../ballistics';
import { closestOnSegmentToRef, Contact, sweepShapes } from '../collision';
import { Bastion } from '../enemies/Bastion';
import { Boss } from '../enemies/Boss';
import { Cruiser } from '../enemies/Cruiser';
import { Emplacement } from '../enemies/Emplacement';
import { EnemyShip } from '../enemies/EnemyShip';
import { GunTower } from '../enemies/GunTower';
import { Leech } from '../enemies/Leech';
import { CRASH_RADIUS, Leviathan } from '../enemies/Leviathan';
import { LeviathanSegment } from '../enemies/LeviathanSegment';
import { Mirage } from '../enemies/PrismWarden';
import { RadarDish } from '../enemies/RadarDish';
import { RiftAnchor } from '../enemies/RiftAnchor';
import type { Entity } from '../Entity';
import { FireWave } from '../hazards/FireWave';
import { isInGaze } from '../hazards/SearchNet';
import { SolarStorm } from '../hazards/SolarStorm';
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
import type { Mission, MissionMarker } from '../Mission';
import type { PlayerShip } from '../PlayerShip';
import { nearestShelter } from '../shade';
import type { Shelter } from '../shade';
import { isInTheClear } from '../reflection';
import { mouthAt, steerThrough } from '../PortalSystem';
import type { PortalMouth } from '../PortalSystem';
import { Station } from '../Station';
import { isHidden } from '../Visibility';
import type { World } from '../World';
import { findErrand } from './errands';
import type { Errand } from './errands';
import { steerAboveDish, steerAround, steerBelowGuns } from './pathing';
import { flyTrench } from './trench';

/** Fastest hand movement of the bot, radians of aim per second. */
const HAND_SPEED = 3.2;
/** Nobody reacts at once, and neither does the bot. */
const REACTION_SECONDS = 0.4;
/** Rocks from this size on are walls to fly along, not pieces to dodge. */
const WALL_RADIUS = 120;
/** Seconds by which the hand trails a target that crosses steadily. */
const HAND_LAG = 0.08;
/** Enemies closer than this come before what the mission wants shot. */
const TASK_FIRST_RANGE = 700;
/** Seconds between two looks at whether an enemy is hidden behind a crystal. */
const SIGHT_SECONDS = 0.4;
/** Enemies further away than this do not keep the bot from its errands. */
const PRESSING_RANGE = 1300;
/** Seconds it takes to tell the Prism Warden from its images. */
const INSPECTION_SECONDS = 4.5;
/** Enemies that far from the marked place are left alone. */
const LEASH = 2600;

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
  private lastLinkId = 0;
  private coilTime = 0;
  private shelter: Shelter | null = null;
  private lookForShelterAt = 0;
  /** Seconds spent waiting at one errand, and whether that was enough of it for now. */
  private waited = 0;
  private isBored = false;
  private readonly sight = new Map<number, { at: number; isHidden: boolean }>();
  /** Between walls in this step: dodging means slipping sideways, not turning away. */
  private isInTrench = false;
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
    // With a wall of fire behind it nobody stops to fight or to refuel.
    const fire = world.hazards.find((hazard) => hazard instanceof FireWave);
    const service = fire ? null : this.neededService(world, player);
    const target = service || fire || mission.holdsFire ? null : this.chooseTarget(world, player);
    const order = mission.markers.find(
      (marker) => marker.order && (marker.target instanceof Vector3 || marker.target.isAlive),
    );
    const errand = service || fire || order ? null : this.chooseErrand(player, target, dt);

    // Whoever is swarmed shakes off the swarm before going on with the task.
    const isSwarmed = target !== null && order?.order === 'shoot' && this.isSwarmed(world, player);

    if (service) this.dockAt(player, service);
    else if (order && !isSwarmed) this.follow(world, player, order, dt);
    else if (errand) this.runErrand(player, errand);
    else if (target instanceof Boss && target.lane) this.enterLane(player, target, target.lane);
    else if (target) this.fight(world, player, target, dt);
    else this.travel(player, dt, fire);
    // Nothing in sight in the fog: listen for echoes.
    if (!target && world.visibility?.pulseReadiness === 1) command.nextTarget = true;

    if (!service) this.lureIntoIce(world, player);
    this.seekShade(world, player);
    if (threat && !this.isInTrench) this.escape(world, player, threat);
    if (!threat) this.keepOutOfLight(world, player);
    this.leaveCoil(world, player);
    // A roll shakes off whatever clings to the hull.
    const isCarrying = world.entities.some(
      (entity) => entity instanceof Leech && entity.isAttached,
    );
    this.carryTime = isCarrying ? this.carryTime + dt : 0;
    if (this.carryTime > REACTION_SECONDS) command.dodge = true;
    this.avoidRocks(world, player);
    this.isInTrench = false;
    this.look(player, dt);
    command.repairKit = player.repairKits > 0 && this.isBadlyHurt(player);
    return command;
  }

  private isSwarmed(world: World, player: PlayerShip): boolean {
    const near = world.entities.filter(
      (entity) =>
        entity.faction === 'alien' &&
        entity.boundingRadius < 15 &&
        Vector3.Distance(entity.position, player.position) < 700,
    );
    return near.length >= 3;
  }

  /** Does what a marker asks for, and shoots at whatever happens to cross the sights. */
  private follow(world: World, player: PlayerShip, marker: MissionMarker, dt: number): void {
    const { target } = marker;
    const isPlace = target instanceof Vector3;
    if (marker.order === 'shoot') {
      // Whoever came through a portal may find what it leads to right in front of the guns.
      const near = this.chooseTarget(world, player);
      const isFace =
        near instanceof Emplacement && Vector3.Distance(near.position, player.position) < 600;
      if (!isPlace) this.fight(world, player, target, dt);
      else if (isFace) this.fight(world, player, near, dt);
      else this.shootAt(world, player, target, dt);
      return;
    }
    const place = isPlace ? target : target.position;
    const found = mouthAt(world, place);
    const short = found ? null : world.portals.shortcut(world, player.position, place);
    if (found) this.flyThrough(player, found.mouth);
    else if (short) this.flyThrough(player, short.entry);
    else this.travel(player, dt, undefined, marker);
    this.shootInPassing(world, player);
  }

  private flyThrough(player: PlayerShip, mouth: PortalMouth): void {
    const { command } = this;
    const isStraight = steerThrough(mouth, player.position, wanted);
    const distance = wanted.length();
    forwardToRef(player.flight.heading, forward);
    const angle = Math.acos(clamp(Vector3.Dot(forward, wanted) / Math.max(distance, 1), -1, 1));
    // Turn first when it lies to the side: at full speed the ship would circle around it.
    const canRush = angle < 0.35 || distance > 700;
    command.throttle = canRush ? 1 : player.flight.throttle > 0.4 ? -1 : 0;
    command.boost = isStraight && angle < 0.2 && distance > 350 && player.flight.fuel > 20;
  }

  private shootInPassing(world: World, player: PlayerShip): void {
    forwardToRef(player.flight.aim, forward);
    for (const entity of world.entities) {
      if (entity.faction !== 'alien' || !entity.isAlive) continue;
      entity.position.subtractToRef(player.position, scratch);
      const distance = scratch.length();
      if (distance > 900) continue;
      const angle = Math.acos(clamp(Vector3.Dot(scratch, forward) / Math.max(distance, 1), -1, 1));
      if (angle < 0.03 + entity.boundingRadius / Math.max(distance, 1)) {
        this.command.firePrimary = !player.isOverheated;
      }
    }
  }

  /** Fires at a place rather than a ship: into the mouth of a portal, for example. */
  private shootAt(
    world: World,
    player: PlayerShip,
    place: Vector3,
    dt: number,
    closest = 130,
  ): void {
    const { command } = this;
    place.subtractToRef(player.position, wanted);
    const distance = Math.max(wanted.length(), 1);
    this.breakAway -= dt;
    if (this.breakAway <= 0 && distance < closest) {
      this.breakAway = closest / 60;
      wanted.scaleToRef(-1 / distance, this.breakDirection);
    }
    if (this.breakAway > 0) {
      wanted.copyFrom(this.breakDirection);
      command.throttle = 1;
      return;
    }
    this.unsteady(world, distance, dt);
    forwardToRef(player.flight.aim, forward);
    const angle = Math.acos(clamp(Vector3.Dot(forward, wanted) / distance, -1, 1));
    const cone = 0.02 + 24 / distance;
    command.firePrimary = angle < cone && distance < 1000 && !player.isOverheated;
    command.fireSecondary = angle < cone * 0.7 && distance < 700;
    // Slow while the shots go in, so that the time in front of it lasts.
    const pace = distance > 800 ? 0.9 : distance > 420 ? 0.35 : 0;
    const excess = player.flight.throttle - pace;
    command.throttle = Math.abs(excess) < 0.05 ? 0 : excess > 0 ? -1 : 1;
    command.boost = distance > 1300 && angle < 0.3 && player.flight.fuel > 25;
    command.strafe = Math.sin(world.time * 0.9) > 0 ? 0.5 : -0.5;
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
        : player.flight.fuel < 8 || (player.flight.fuel < 35 && this.isCalm(world, player))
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

  /** Nobody near, no clock running, and a pump just round the corner. */
  private isCalm(world: World, player: PlayerShip): boolean {
    if (this.mission.deadline !== null) return false;
    let hasPump = false;
    for (const entity of world.entities) {
      const distance = Vector3.Distance(entity.position, player.position);
      if (entity.faction === 'alien' && !(entity instanceof RiftAnchor) && distance < 1500) {
        return false;
      }
      hasPump ||= entity instanceof Station && entity.service === 'fuel' && distance < 1800;
    }
    return hasPump;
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
    // With a way to go, nobody runs after enemies behind a wall of crystal.
    const hasWay = this.mission.markers.some(({ target }) => target instanceof Vector3);
    const isHurried = hasWay && this.mission.deadline !== null;
    const task = this.mission.markers.find(({ kind }) => kind === 'objective')?.target;
    const post = task instanceof Vector3 ? task : task?.position;
    for (const entity of world.entities) {
      if (entity.faction !== 'alien' || !entity.isAlive || entity.isUntouchable) continue;
      if (isHidden(world, entity) || !hasSoftSpot(entity)) continue;
      const priority = entity instanceof EnemyShip ? entity.priority : 0;
      if (priority === -Infinity || this.seesThrough(world, entity)) continue;
      const isBehindCover = this.isHidden(world, player, entity);
      if (isBehindCover && hasWay) continue;
      // Closed claws and sleeping guns are not worth a shot.
      if (entity instanceof RiftAnchor && !entity.isOpen) continue;
      if (entity instanceof GunTower && !entity.isAwake) continue;
      const gap = Vector3.Distance(entity.position, player.position) - entity.boundingRadius;
      // Nor does anybody follow a stray drone for miles while there is something to do.
      if (post && Vector3.Distance(entity.position, post) > LEASH && gap > 700) continue;
      // With the clock running, only what is right in front is worth a shot.
      if (isHurried && gap > 220) continue;
      const distance = entity.boundingRadius > 40 ? Math.max(0, gap - 500) : gap;
      // Clear the small ships that press hard, but keep working on the big one.
      const isBusyWithEscort = Math.sin(world.time * 0.45) > 0.6;
      const isSameLink = entity instanceof LeviathanSegment && entity.id === this.lastLinkId;
      const score =
        distance +
        (entity.boundingRadius > 40 && isBusyWithEscort ? 1500 : 0) -
        (isSameLink ? 160 : 0) +
        (isBehindCover ? 900 : 0) -
        priority;
      if (score >= bestScore) continue;
      bestScore = score;
      best = entity;
    }
    // Links of a serpent slide past each other: stay on one joint.
    this.lastLinkId = best instanceof LeviathanSegment ? best.id : 0;
    return bestScore < TASK_FIRST_RANGE ? best : (this.nearestTask(player) ?? best);
  }

  /** Something harmless that the mission wants shot, see `Mission.markTarget`. */
  private nearestTask(player: PlayerShip): Entity | null {
    let nearest: Entity | null = null;
    for (const { target, isTarget } of this.mission.markers) {
      if (!isTarget || target instanceof Vector3 || !target.isAlive) continue;
      if (
        !nearest ||
        Vector3.DistanceSquared(target.position, player.position) <
          Vector3.DistanceSquared(nearest.position, player.position)
      ) {
        nearest = target;
      }
    }
    return nearest;
  }

  /** After a good look at it: an image that turns the wrong way round. */
  private seesThrough(world: World, entity: Entity): boolean {
    return entity instanceof Mirage && world.time - entity.bornAt > INSPECTION_SECONDS;
  }

  /** Behind a large crystal. Looked up now and then, as a person would. */
  private isHidden(world: World, player: PlayerShip, entity: Entity): boolean {
    const known = this.sight.get(entity.id);
    if (known && world.time - known.at < SIGHT_SECONDS) return known.isHidden;
    const isHidden = !isInTheClear(world, player.position, entity.position);
    this.sight.set(entity.id, { at: world.time, isHidden });
    return isHidden;
  }

  private chooseErrand(player: PlayerShip, target: Entity | null, dt: number): Errand | null {
    const errand = findErrand(this.mission);
    const { patience } = errand ?? {};
    if (patience === undefined || this.isBored) this.waited = Math.max(0, this.waited - dt);
    else this.waited += dt;
    if (this.waited === 0) this.isBored = false;
    if (patience !== undefined) {
      this.isBored ||= this.waited > patience;
      if (this.isBored) return null;
    }
    if (!errand || errand.isUrgent || !target) return errand;
    const gap = Vector3.Distance(target.position, player.position);
    return gap < PRESSING_RANGE ? null : errand;
  }

  /** Shoots at a thing from a distance, or flies to a place. */
  private runErrand(player: PlayerShip, { place, range, isPassing }: Errand): void {
    const { command } = this;
    place.subtractToRef(player.position, wanted);
    const distance = Math.max(wanted.length(), 1);
    forwardToRef(player.flight.aim, forward);
    if (range === null) {
      command.throttle = distance > 220 || isPassing ? 1 : player.flight.throttle > 0.4 ? -1 : 0;
      const isLinedUp = Vector3.Dot(forward, wanted) > distance * 0.96;
      // A narrow gate at an angle is easier at half speed.
      if (isPassing && distance < 260 && !isLinedUp) {
        command.throttle = player.flight.throttle > 0.4 ? -1 : 0;
      }
      command.boost = isPassing === true && isLinedUp && distance > 620 && player.flight.fuel > 15;
      return;
    }
    const angle = Math.acos(clamp(Vector3.Dot(forward, wanted) / distance, -1, 1));
    command.firePrimary = angle < 0.012 + 4 / distance && distance < 1250 && !player.isOverheated;
    command.throttle = distance > range ? 1 : player.flight.throttle > 0.08 ? -1 : 0;
    // Too close to hit a rim: swing out sideways and come back.
    if (distance < range * 0.45) command.strafe = 1;
  }

  /** The part of a large ship worth shooting at, or its centre. */
  private aimAt(target: Entity, player: PlayerShip, out: Vector3): void {
    out.copyFrom(target.position);
    if (target instanceof Emplacement) {
      out.addInPlace(target.up.scaleInPlace(12));
      for (const shape of target.shapes) {
        if (shape.kind !== 'sphere' || target.parts.armourOf(shape.part) > 0.5) continue;
        rotateToRef(shape.center, target.rotation, out).addInPlace(target.position);
      }
      return;
    }
    if (target.boundingRadius < 40) return;
    let best = Infinity;
    for (const shape of target.shapes) {
      if (shape.part === 'hull' || shape.part === 'door' || shape.kind === 'capsule') continue;
      if (target.parts.stateOf(shape.part) === PartState.Broken) continue;
      const armour = target.parts.armourOf(shape.part);
      if (armour >= 0.9) continue;
      rotateToRef(shape.center, target.rotation, zone).addInPlace(target.position);
      // The core before all else, and the engines of whoever runs away.
      const isFirst =
        shape.part === 'core' ||
        shape.part === 'loom' ||
        (target instanceof Cruiser && target.destination && shape.part.startsWith('engine'));
      // What glows and lies open is worth a longer shot than what is merely close.
      const distance =
        Vector3.Distance(zone, player.position) + armour * 900 - (isFirst ? 5000 : 0);
      if (distance >= best) continue;
      best = distance;
      out.copyFrom(zone);
    }
  }

  /** Whether a shot at a zone of a large ship would get there. */
  private canSee(player: PlayerShip, target: Entity, place: Vector3): boolean {
    if (!sweepShapes(player.position, place, 1, target.shapes, target, contact)) return true;
    return Vector3.Distance(contact.point, place) < 18;
  }

  private fight(world: World, player: PlayerShip, target: Entity, dt: number): void {
    const { command } = this;
    if (target instanceof Bastion) {
      this.isInTrench = flyTrench(world, player, target, command, wanted);
      return;
    }
    this.aimAt(target, player, goal);
    const short = world.portals.shortcut(world, player.position, goal);
    if (short && Vector3.Distance(player.position, goal) > 500) {
      this.flyThrough(player, short.entry);
      return;
    }
    // A dome swallows every shot from outside: get in first.
    if (world.domes.some((dome) => dome.contains(goal) && !dome.contains(player.position))) {
      goal.subtractToRef(player.position, wanted);
      command.throttle = 1;
      command.boost = wanted.length() > 500 && player.flight.fuel > 25;
      return;
    }
    // A plate of the fortress in between: round its edge.
    if (steerAround(world, player.position, goal, wanted)) {
      command.throttle = 1;
      return;
    }
    if (target instanceof Cruiser && !this.canSee(player, target, goal)) {
      // Its own hull hides the weak spot: round to the side where it lies open.
      goal.subtractToRef(target.position, away).normalize();
      goal.addToRef(away.scaleInPlace(420), wanted).subtractInPlace(player.position);
      command.throttle = 1;
      return;
    }
    if (target instanceof GunTower && steerBelowGuns(target, player.position, wanted)) {
      command.throttle = 1;
      command.boost = player.flight.fuel > 40;
      return;
    }
    if (target instanceof RadarDish && steerAboveDish(target, player.position, wanted)) {
      command.throttle = 1;
      command.boost = wanted.length() > 700 && player.flight.fuel > 40;
      return;
    }
    if (target instanceof Emplacement && !(target instanceof GunTower)) {
      // It does not move, so neither does the ship: hover and aim.
      this.shootAt(world, player, goal, dt, 70);
      return;
    }
    const weapon = player.loadout.primary;
    if (!leadPointToRef(player.position, weapon.speed, goal, target.velocity, lead)) {
      lead.copyFrom(goal);
    }
    if (target instanceof LeviathanSegment) {
      // A long steady sweep: the hand runs ahead of it instead of trailing behind.
      lead.addInPlace(target.velocity.scaleToRef(HAND_LAG, scratch));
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
    if (target.faction !== 'alien' && this.goAround(world, player, target)) return;
    wanted.scaleInPlace(1 / distance);
    forwardToRef(player.flight.aim, forward);
    const angle = Math.acos(clamp(Vector3.Dot(forward, wanted), -1, 1));
    const size = isLarge ? 8 : target instanceof LeviathanSegment ? 5 : target.boundingRadius;
    const cone = 0.035 + size / distance;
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

  /** With a friend in the line of fire: flies to the open side of the target instead. */
  private goAround(world: World, player: PlayerShip, target: Entity): boolean {
    const hit = world.sweep(player.position, target.position, 2, 'player');
    if (!hit || hit.entity === target) return false;
    const blocker = hit.entity?.position ?? hit.obstacle?.position ?? target.position;
    target.position.subtractToRef(blocker, away);
    if (away.lengthSquared() < 1) return false;
    away.normalize().scaleInPlace(280).addInPlace(target.position);
    away.subtractToRef(player.position, wanted);
    this.command.throttle = player.flight.throttle < 0.7 ? 1 : 0;
    return true;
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

  private travel(
    player: PlayerShip,
    dt: number,
    fire?: FireWave,
    marker = this.mission.markers.find(
      ({ kind, target }) => kind !== 'station' && (target instanceof Vector3 || target.isAlive),
    ),
  ): void {
    const { command } = this;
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
    if (!(marker.target instanceof Vector3) && (marker.order || marker.kind !== 'objective')) {
      // Something to stay close to, not to run into: circle it.
      const keep = marker.target.boundingRadius + 160;
      if (distance < keep * 1.6) {
        Vector3.CrossToRef(Vector3.UpReadOnly, wanted, scratch);
        wanted.scaleInPlace(clamp((distance - keep) / keep, -1, 1) / Math.max(distance, 1));
        wanted.addInPlace(scratch.normalize());
        command.throttle = player.flight.throttle > 0.4 ? -1 : 0;
        return;
      }
    }
    // Slows down at the end, but never so far that it stops short of the place.
    command.throttle = distance > 250 ? 1 : player.flight.throttle > 0.4 ? -0.5 : 0.2;
    command.boost = distance > 1200 && player.flight.fuel > 40;
    if (fire) {
      forwardToRef(player.flight.aim, forward);
      const isAhead = Vector3.Dot(forward, wanted) > distance * 0.9;
      command.boost = isAhead && distance > 300 && fire.leadOf(player.position) < 1000;
    }
    if (!(marker.target instanceof Vector3) && marker.kind === 'objective') {
      // Solid things are looked at from beside them.
      const reach = marker.target.boundingRadius + 70;
      if (distance < reach) command.throttle = player.flight.throttle > 0 ? -1 : 0;
    }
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

  /** Slips out of the light of the radar dishes, sideways and by the shorter way. */
  private keepOutOfLight(world: World, player: PlayerShip): void {
    for (const dish of world.entities) {
      if (!(dish instanceof RadarDish) || !dish.isAlive) continue;
      future.copyFrom(player.velocity).addInPlace(player.position);
      if (!isInGaze(dish, future, 1.25) && !isInGaze(dish, player.position, 1.1)) continue;
      player.position.subtractToRef(dish.head, away);
      const along = Vector3.Dot(away, dish.gaze);
      // Close to its foot there is no light to flee from.
      if (along < 150) continue;
      away.subtractInPlace(dish.gaze.scaleToRef(along, scratch));
      if (away.lengthSquared() < 1) upToRef(player.flight.heading, away);
      wanted.normalize().addInPlace(away.normalize().scaleInPlace(1.3));
      this.command.throttle = 1;
      return;
    }
  }

  private escape(world: World, player: PlayerShip, shape: TelegraphShape): void {
    const { command } = this;
    nearestAxisPointToRef(shape, player.position, axisPoint);
    player.position.subtractToRef(axisPoint, away);
    if (away.lengthSquared() < 1) upToRef(player.flight.heading, away);
    away.normalize();
    rightToRef(player.flight.heading, scratch);
    const side = Vector3.Dot(away, scratch);
    command.strafe = side >= 0 ? 1 : -1;
    // A roll into the rock next to the ship would hurt more than most attacks.
    scratch.scaleToRef(command.strafe * 75, future).addInPlace(player.position);
    const isWalled = world.obstacles.sweep(player.position, future, 9, contact) !== null;
    if (isWalled) command.strafe = 0;
    command.dodge =
      player.flight.dodgeCooldown <= 0 && Math.abs(side) > 0.25 && command.strafe !== 0;
    wanted.normalize().addInPlace(away.scaleInPlace(1.6));
    command.throttle = 1;
    command.boost = shape.kind === 'sphere' && player.flight.fuel > 5;
  }

  /**
   * Brings a large block of ice between itself and the far end of the red corridor, so that
   * the serpent rams it after the usual escape. Between charges it only stays near the ice.
   */
  private lureIntoIce(world: World, player: PlayerShip): void {
    const boss = world.entities.find((entity) => entity instanceof Leviathan);
    if (!(boss instanceof Leviathan)) return;
    if (boss.stunned > 1) {
      // Now or never: close in while it lies still.
      const gap = Vector3.Distance(boss.position, player.position);
      this.command.boost ||= gap > 450 && player.flight.fuel > 15;
      return;
    }
    if (boss.isOpen || boss.mode === 'dash') return;
    const isAiming = boss.mode === 'aim';
    let nearest = isAiming ? 520 : 1300;
    let gap = 0;
    for (const { position, radius, surface } of world.obstacles.near(player.position, nearest)) {
      if (radius < CRASH_RADIUS + 15 || surface !== 'ice') continue;
      if (Vector3.Distance(position, boss.position) > 1100) continue;
      const distance = Vector3.Distance(position, player.position) - radius;
      if (distance >= nearest) continue;
      nearest = distance;
      gap = radius + 90;
      spot.copyFrom(position);
    }
    if (gap === 0) return;
    if (!isAiming && (nearest < 300 || this.command.firePrimary)) return;
    boss.position.subtractToRef(spot, away).normalize();
    spot.addInPlace(away.scaleInPlace(gap));
    spot.subtractToRef(player.position, wanted);
    this.command.throttle = wanted.length() > 140 ? 1 : -1;
    this.command.boost = false;
  }

  /**
   * An announced storm: fights on for as long as the way to the nearest shadow allows, then
   * waits there with its guns on whatever comes near.
   */
  private seekShade(world: World, player: PlayerShip): void {
    const storm = world.hazards.find((hazard) => hazard instanceof SolarStorm);
    if (!storm?.isDangerous) {
      this.shelter = null;
      return;
    }
    if (world.time >= this.lookForShelterAt) {
      this.lookForShelterAt = world.time + 0.5;
      this.shelter = nearestShelter(world, this.shelter?.position ?? player.position, storm.sun);
    }
    if (!this.shelter) return;
    const { position, radius } = this.shelter;
    position.subtractToRef(player.position, away);
    const distance = away.length();
    const secondsLeft = storm.phase === 'warning' ? storm.phaseEndsAt - world.time : 0;
    if (distance / 130 + 5 < secondsLeft) return;
    const { command } = this;
    command.boost = false;
    if (!storm.isPlayerExposed && distance < radius * 0.75) {
      command.strafe = 0;
      command.throttle = player.flight.throttle > 0.05 ? -1 : 0;
      return;
    }
    wanted.copyFrom(away);
    command.throttle = distance > 220 || player.flight.throttle < 0.35 ? 1 : -1;
    command.boost = distance > 330 && distance / 130 > secondsLeft - 1 && player.flight.fuel > 0;
    command.strafe = 0;
  }

  /** Out of a closing ring through one of its open sides, never through the body. */
  private leaveCoil(world: World, player: PlayerShip): void {
    const boss = world.entities.find((entity) => entity instanceof Leviathan);
    const coil = boss instanceof Leviathan ? boss.coil : null;
    const isInside = coil && Vector3.Distance(player.position, coil.center) < coil.radius + 60;
    this.coilTime = isInside ? this.coilTime + STEP_SECONDS : 0;
    if (!coil || this.coilTime < REACTION_SECONDS + 0.8) return;
    player.position.subtractToRef(coil.center, away);
    forwardToRef(player.flight.heading, forward);
    const side = Vector3.Dot(away, coil.axis) + Vector3.Dot(forward, coil.axis) * 60;
    wanted.copyFrom(coil.axis).scaleInPlace(side >= 0 ? 1 : -1);
    this.command.throttle = 1;
    forwardToRef(player.flight.aim, forward);
    this.command.boost = Vector3.Dot(forward, wanted) > 0.7 && player.flight.fuel > 0;
  }

  /** Between walls on several sides nobody flies at full speed. */
  private isConfined(world: World, player: PlayerShip): boolean {
    let walls = 0;
    for (const { position, radius } of world.obstacles.near(player.position, 150)) {
      if (radius < 40 || Vector3.Distance(position, player.position) > radius + 150) continue;
      walls++;
    }
    return walls >= 6;
  }

  private avoidRocks(world: World, player: PlayerShip): void {
    const speed = player.velocity.length();
    if (speed > 95 && this.isConfined(world, player)) {
      this.command.boost = false;
      this.command.throttle = -1;
    }
    future.copyFrom(player.velocity).scaleInPlace(1.4).addInPlace(player.position);
    const rock = world.obstacles.sweep(player.position, future, 12, contact);
    if (rock) {
      nearestOnPath(player.position, future, rock.position, axisPoint);
      axisPoint.subtractInPlace(rock.position);
      if (axisPoint.lengthSquared() < 1) upToRef(player.flight.heading, axisPoint);
      wanted.normalize();
      if (rock.radius <= WALL_RADIUS) {
        wanted.addInPlace(axisPoint.normalize().scaleInPlace(2.4));
      }
      if (contact.distance < 0.5 && speed > 80) this.command.throttle = -1;
      this.command.boost = false;
    }
    // Nobody turns towards a wall that is in plain sight either.
    if (wanted.lengthSquared() > 1e-6) {
      future
        .copyFrom(wanted)
        .normalize()
        .scaleInPlace(Math.max(speed, 150) * 1.6);
      const wall = world.obstacles.sweep(
        player.position,
        future.addInPlace(player.position),
        25,
        contact,
      );
      if (wall && wall.radius > WALL_RADIUS) {
        this.slideAlong(player, wall.position);
        this.command.boost = false;
      } else if (rock && rock.radius > WALL_RADIUS) this.slideAlong(player, rock.position);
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
      if (this.isInTrench && entity instanceof Bastion) continue;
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

  /** Too large to swerve past at the last moment: turns along the face of the rock. */
  private slideAlong(player: PlayerShip, center: Vector3): void {
    player.position.subtractToRef(center, away).normalize();
    wanted.normalize();
    const into = Vector3.Dot(wanted, away);
    if (into > 0.2) return;
    wanted.subtractInPlace(away.scaleToRef(into, scratch));
    // Head-on there is no better side: take the one that is quickest to turn to.
    if (wanted.length() < 0.4) wanted.addInPlace(rightToRef(player.flight.heading, scratch));
    wanted.normalize().addInPlace(away.scaleInPlace(0.4));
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

/** Whether shots can do anything to it at the moment. */
function hasSoftSpot({ shapes, parts }: Entity): boolean {
  return shapes.some(
    ({ part }) => parts.armourOf(part) < 0.9 && parts.stateOf(part) !== PartState.Broken,
  );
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
const spot = new Vector3();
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
