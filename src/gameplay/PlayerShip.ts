import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';
import { PartState } from '@/contracts/parts';
import type { ShipPartId } from '@/contracts/parts';
import type { PickupKind } from '@/contracts/events';
import type { SurfaceKind } from '@/contracts/surfaces';

import { AbilitySlot } from './abilities';
import type { AbilityId } from './abilities';
import { leadPointToRef } from './ballistics';
import type { ColliderShape } from './collision';
import { DOCK_RANGE, Docking } from './Docking';
import { Entity } from './Entity';
import { BASE_FLIGHT_STATS, FlightModel } from './FlightModel';
import type { FlightCondition, FlightStats } from './FlightModel';
import { clamp, forwardToRef, rotateToRef, upToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { PartSpec, ShieldSpec } from './PartModel';
import { Station } from './Station';
import { Targeting } from './Targeting';
import { PLAYER_WEAPONS } from './weapons';
import type { WeaponDef } from './weapons';
import type { World } from './World';

/** The camera sits here relative to the ship, along the aim. Shots converge on its centre line. */
export const CAMERA_DISTANCE = 23;
export const CAMERA_HEIGHT = 5.2;

export interface PlayerLoadout {
  flight: FlightStats;
  parts: readonly PartSpec[];
  shield: ShieldSpec;
  primary: WeaponDef;
  secondary: WeaponDef;
  secondaryAmmo: number;
  repairKits: number;
  abilities: readonly AbilityId[];
  /** Seconds to lock a missile onto a target. */
  lockSeconds: number;
  /** Aim assist cone in radians. 0 turns it off. */
  aimAssist: number;
}

export const BASE_LOADOUT: Readonly<PlayerLoadout> = {
  flight: BASE_FLIGHT_STATS,
  parts: [
    { id: 'wingL', toughness: 90 },
    { id: 'wingR', toughness: 90 },
    { id: 'engineL', toughness: 85 },
    { id: 'engineR', toughness: 85 },
    { id: 'canopy', toughness: 70 },
    { id: 'weapons', toughness: 80 },
    { id: 'hull', toughness: 170, isVital: true },
  ] satisfies (PartSpec & { id: ShipPartId })[],
  shield: { capacity: 60, rechargeDelay: 5, rechargePerSecond: 14 },
  primary: PLAYER_WEAPONS.pulseCannon,
  secondary: PLAYER_WEAPONS.homingMissile,
  secondaryAmmo: 12,
  repairKits: 2,
  abilities: ['emp'],
  lockSeconds: 1,
  aimAssist: 0.022,
};

const WING_HALF = new Vector3(2.3, 0.45, 2.1);

/** Volumes that receive shots, in metres. They follow the 14 m by 13 m hull. */
const SHAPES: readonly ColliderShape[] = [
  capsule('hull', 0, 0, -4.5, 0, 0, 3.6, 1.5),
  capsule('wingL', -2, -0.1, -1.2, -6.2, -0.3, -2.4, 0.7),
  capsule('wingR', 2, -0.1, -1.2, 6.2, -0.3, -2.4, 0.7),
  // Wing plates: the capsules above only cover the spars.
  { kind: 'box', part: 'wingL', center: new Vector3(-4.1, -0.2, -1.8), half: WING_HALF },
  { kind: 'box', part: 'wingR', center: new Vector3(4.1, -0.2, -1.8), half: WING_HALF },
  capsule('engineL', -2.1, 0.1, -6, -2.1, 0.1, -2.6, 1),
  capsule('engineR', 2.1, 0.1, -6, 2.1, 0.1, -2.6, 1),
  { kind: 'sphere', part: 'canopy', center: new Vector3(0, 0.95, 2.4), radius: 1.05 },
  { kind: 'sphere', part: 'weapons', center: new Vector3(0, -0.8, 4.6), radius: 1 },
];

/** Spheres that touch the world when the ship flies into something. */
const PROBES: readonly { part: ShipPartId; offset: Vector3; radius: number }[] = [
  { part: 'hull', offset: new Vector3(0, 0, 0), radius: 2.3 },
  { part: 'canopy', offset: new Vector3(0, 0.3, 5.4), radius: 1.3 },
  { part: 'wingL', offset: new Vector3(-5.4, -0.2, -2), radius: 1.1 },
  { part: 'wingR', offset: new Vector3(5.4, -0.2, -2), radius: 1.1 },
  { part: 'engineL', offset: new Vector3(-2.1, 0.1, -5.4), radius: 1.2 },
  { part: 'engineR', offset: new Vector3(2.1, 0.1, -5.4), radius: 1.2 },
];

/** Where the wing guns fire from, and the part that carries each of them. */
export const MUZZLES: readonly { part: ShipPartId; offset: Vector3 }[] = [
  { part: 'wingL', offset: new Vector3(-3.9, -0.45, 2.2) },
  { part: 'wingR', offset: new Vector3(3.9, -0.45, 2.2) },
];

const AIM_RANGE = 1400;
/** Closing speeds below this only scrape the paint. */
const GRAZE_SPEED = 14;
/** Closing speed that deals `CRASH_DAMAGE`; damage grows with the square of the speed. */
const CRASH_SPEED = 150;
const CRASH_DAMAGE = 150;
/** Boosting head-on into something solid is always fatal, but not absurdly so. */
const MAX_CRASH_DAMAGE = 700;
const BOUNCE = 0.35;
const GRAZE_EVENT_INTERVAL = 0.06;
const COOLING_PER_SECOND = 0.42;
/** Overdrive takes the engines past their limit. */
const OVERDRIVE_SPEED = 1.3;

export class PlayerShip extends Entity {
  readonly parts: PartModel;
  readonly shapes = SHAPES;
  readonly boundingRadius = 8.5;
  readonly flight: FlightModel;
  /** Aim at the previous step, for the camera. */
  readonly previousAim = new Quaternion();

  /** 0 to 1. The primary weapon locks at 1 until it is cool again. */
  heat = 0;
  isOverheated = false;
  secondaryAmmo: number;
  repairKits: number;
  readonly targeting = new Targeting();
  readonly abilities: readonly AbilitySlot[];
  /** Collected during this mission. */
  scrap = 0;
  cores = 0;
  /** Station in reach that would let the ship dock now. */
  dockable: Station | null = null;
  docking: Docking | null = null;
  /** Seconds left with dead instruments after an EMP hit. */
  disrupted = 0;
  /** Factor on the aim assist of the ship: other hands need more help than those on a mouse. */
  assistScale = 1;
  /** Point in space under the crosshair. */
  readonly aimPoint = new Vector3();

  private command: Readonly<PilotCommand> = createPilotCommand();
  private primaryCooldown = 0;
  private secondaryCooldown = 0;
  private lastGrazeAt = -1;

  constructor(readonly loadout: Readonly<PlayerLoadout> = BASE_LOADOUT) {
    super('player', 'player');
    this.parts = new PartModel(loadout.parts, loadout.shield);
    this.flight = new FlightModel({ ...loadout.flight });
    this.secondaryAmmo = loadout.secondaryAmmo;
    this.repairKits = loadout.repairKits;
    this.abilities = loadout.abilities.map((id) => new AbilitySlot(id));
  }

  /** Selected enemy, 0 for none. */
  get targetId(): number {
    return this.targeting.targetId;
  }

  override rememberState(): void {
    super.rememberState();
    this.previousAim.copyFrom(this.flight.aim);
  }

  setCommand(command: Readonly<PilotCommand>): void {
    this.command = command;
  }

  step(world: World, dt: number): void {
    const { flight, command } = this;
    if (this.docking) {
      this.stepDocking(world, this.docking, dt);
      return;
    }
    const wasBoosting = flight.isBoosting;
    const couldDodge = flight.dodgeCooldown <= 0;
    flight.condition = this.flightCondition();
    flight.position.copyFrom(this.position);
    flight.velocity.copyFrom(this.velocity);
    flight.step(command, dt);
    this.position.copyFrom(flight.position);
    this.velocity.copyFrom(flight.velocity);
    this.rotation.copyFrom(flight.rotation);
    this.isUntouchable = flight.isUntouchable;

    if (command.dodge && couldDodge && flight.isDodging) {
      const direction = rotateToRef(
        scratch.set(flight.dodgeDirection, 0, 0),
        flight.heading,
        new Vector3(),
      );
      world.events.emit('dodged', { entityId: this.id, direction });
    }
    if (flight.isBoosting !== wasBoosting) {
      world.events.emit('boostChanged', { entityId: this.id, isOn: flight.isBoosting });
    }
    if (command.repairKit) this.useRepairKit(world);

    this.collide(world);
    if (!this.isAlive) return;
    this.disrupted = Math.max(0, this.disrupted - dt);
    this.updateAimPoint(world);
    this.targeting.step(world, this, command.nextTarget, dt);
    this.abilities.forEach((slot, index) => {
      slot.step(world, this, index === 0 ? command.ability1 : command.ability2, dt);
    });
    this.updateWeapons(world, dt);
    this.findDock(world);
    if (command.interact && this.dockable) this.startDocking(this.dockable);
  }

  /** EMP hit: the shield collapses, the lock is lost and the HUD goes wild for a while. */
  disrupt(world: World, seconds: number): void {
    this.disrupted = Math.max(this.disrupted, seconds);
    this.targeting.lockProgress = 0;
    if (!this.parts.isShieldUp) return;
    this.parts.shield = 0;
    world.events.emit('shieldChanged', {
      entityId: this.id,
      isUp: false,
      position: this.position.clone(),
    });
  }

  isAbilityActive(id: AbilityId): boolean {
    return this.abilities.some((slot) => slot.id === id && slot.isActive);
  }

  collect(kind: PickupKind, amount: number): void {
    if (kind === 'scrap') this.scrap += amount;
    else if (kind === 'core') this.cores += amount;
    else if (kind === 'repairKit') this.repairKits += amount;
    else this.secondaryAmmo += amount;
  }

  /** Turns the whole ship, aim included, while something else does the flying. */
  holdAttitude(rotation: Quaternion): void {
    this.flight.aim.copyFrom(rotation);
    this.flight.heading.copyFrom(rotation);
    this.flight.rotation.copyFrom(rotation);
    this.flight.turnVelocity.setAll(0);
    this.flight.bank = 0;
    this.rotation.copyFrom(rotation);
  }

  startDocking(station: Station): void {
    this.docking = new Docking(station, this);
    this.dockable = null;
    this.flight.isBoosting = false;
    this.flight.throttle = 0.5;
  }

  private stepDocking(world: World, docking: Docking, dt: number): void {
    // Safe inside the bay: docking must never be a trap.
    this.isUntouchable = true;
    if (docking.step(world, this, this.command.interact, dt)) return;
    this.docking = null;
    this.isUntouchable = false;
  }

  private findDock(world: World): void {
    this.dockable = null;
    let nearest = DOCK_RANGE;
    for (const entity of world.entities) {
      if (!(entity instanceof Station) || !entity.isAlive || entity.faction !== 'player') continue;
      const distance = Vector3.Distance(entity.dockPosition, this.position);
      if (distance >= nearest) continue;
      nearest = distance;
      this.dockable = entity;
    }
  }

  /** Sets position, attitude and speed in one go, for mission starts and docking. */
  place(position: Vector3, rotation: Quaternion): void {
    this.flight.reset(position, rotation);
    this.velocity.setAll(0);
    this.teleport(position, rotation);
  }

  private flightCondition(): FlightCondition {
    const wing = (state: PartState): number =>
      state === PartState.Broken ? 0.55 : state === PartState.Critical ? 0.75 : 1;
    const engine = (state: PartState): number =>
      state === PartState.Broken ? 0.55 : state === PartState.Critical ? 0.8 : 1;
    const left = this.parts.stateOf('engineL');
    const right = this.parts.stateOf('engineR');
    const pull = (state: PartState): number => (state === PartState.Broken ? 0.09 : 0);
    const drive = this.isAbilityActive('overdrive') ? OVERDRIVE_SPEED : 1;
    return {
      speed: (drive * (engine(left) + engine(right))) / 2,
      turnLeft: wing(this.parts.stateOf('wingL')),
      turnRight: wing(this.parts.stateOf('wingR')),
      canBoost: left !== PartState.Broken && right !== PartState.Broken,
      // The working engine pushes the nose towards the dead one.
      yawPull: pull(right) - pull(left),
    };
  }

  private useRepairKit(world: World): void {
    if (this.repairKits <= 0) return;
    const change = this.parts.repairWorstByOneState();
    if (!change) return;
    this.repairKits--;
    world.events.emit('partChanged', {
      entityId: this.id,
      position: this.position.clone(),
      ...change,
    });
  }

  private collide(world: World): void {
    // Two rounds: a corner can touch two surfaces at once.
    for (let round = 0; round < 2; round++) {
      let deepest = 0;
      let part: ShipPartId = 'hull';
      let surface = world.overlap(this.position, this.boundingRadius, this)?.surface;
      if (surface === undefined) return;
      let otherId = 0;
      otherVelocity.setAll(0);
      for (const probe of PROBES) {
        rotateToRef(probe.offset, this.rotation, probePosition).addInPlace(this.position);
        const hit = world.overlap(probePosition, probe.radius, this);
        if (!hit || hit.contact.distance <= deepest) continue;
        deepest = hit.contact.distance;
        part = probe.part;
        surface = hit.surface;
        otherId = hit.entity?.id ?? 0;
        if (hit.entity) otherVelocity.copyFrom(hit.entity.velocity);
        else otherVelocity.setAll(0);
        normal.copyFrom(hit.contact.normal);
        point.copyFrom(hit.contact.point);
      }
      if (deepest <= 0) return;
      this.position.addInPlace(normal.scaleToRef(deepest, scratch));
      const closing = -(
        (this.velocity.x - otherVelocity.x) * normal.x +
        (this.velocity.y - otherVelocity.y) * normal.y +
        (this.velocity.z - otherVelocity.z) * normal.z
      );
      if (closing <= 0) continue;
      this.velocity.addInPlace(normal.scaleToRef(closing * (1 + BOUNCE), scratch));
      this.reportCollision(world, part, surface, closing, otherId);
      if (!this.isAlive) return;
    }
  }

  private reportCollision(
    world: World,
    part: ShipPartId,
    surface: SurfaceKind,
    impactSpeed: number,
    otherId: number,
  ): void {
    const isGraze = impactSpeed < GRAZE_SPEED;
    if (isGraze && world.time - this.lastGrazeAt < GRAZE_EVENT_INTERVAL) return;
    this.lastGrazeAt = world.time;
    world.events.emit('collision', {
      entityId: this.id,
      surface,
      position: point.clone(),
      normal: normal.clone(),
      impactSpeed,
      isGraze,
    });
    if (isGraze) return;
    const other = world.entity(otherId);
    // A drone is swatted aside, a frigate is a wall.
    const mass = other ? clamp((other.boundingRadius / 30) ** 0.8, 0.12, 1) : 1;
    const energy = CRASH_DAMAGE * (impactSpeed / CRASH_SPEED) ** 2;
    const amount = Math.min(energy * mass, MAX_CRASH_DAMAGE * mass);
    const into = normal.scale(-1);
    const at = point.clone();
    const away = normal.clone();
    world.damageEntity(this, part, amount, 'collision', at, away, into, otherId);
    if (other) world.damageEntity(other, 'hull', energy, 'collision', at, into, away, this.id);
  }

  private updateAimPoint(world: World): void {
    const { aim } = this.flight;
    forwardToRef(aim, aimForward);
    upToRef(aim, aimUp);
    this.position.addToRef(aimUp.scaleToRef(CAMERA_HEIGHT, scratch), aimOrigin);
    aimOrigin.addToRef(aimForward.scaleToRef(AIM_RANGE, scratch), aimEnd);
    const hit = world.sweep(aimOrigin, aimEnd, 0.5, 'player');
    // Things right in front of the camera would cross the shots before they leave the ship.
    if (hit && hit.contact.distance * AIM_RANGE > 40) this.aimPoint.copyFrom(hit.contact.point);
    else this.aimPoint.copyFrom(aimEnd);
  }

  private updateWeapons(world: World, dt: number): void {
    this.primaryCooldown -= dt;
    this.secondaryCooldown -= dt;
    const damaged = this.parts.stateOf('weapons');
    const cooling = damaged >= PartState.Critical ? COOLING_PER_SECOND * 0.6 : COOLING_PER_SECOND;
    if (!this.command.firePrimary || this.isOverheated) {
      this.heat = Math.max(0, this.heat - cooling * dt);
      if (this.heat <= 0) this.isOverheated = false;
    }
    if (this.command.firePrimary && !this.isOverheated && this.primaryCooldown <= 0) {
      this.firePrimary(world);
    }
    if (
      this.command.fireSecondary &&
      this.secondaryCooldown <= 0 &&
      this.secondaryAmmo > 0 &&
      damaged !== PartState.Broken
    ) {
      this.fireSecondary(world);
    }
  }

  /** Both wing guns fire together; a broken wing silences its gun. */
  private firePrimary(world: World): void {
    const weapon = this.loadout.primary;
    const isOverdriven = this.isAbilityActive('overdrive');
    this.primaryCooldown = weapon.interval * (isOverdriven ? 0.6 : 1);
    if (!isOverdriven) this.heat += weapon.heat;
    if (this.heat >= 1) {
      this.heat = 1;
      this.isOverheated = true;
      world.events.emit('weaponOverheated', { entityId: this.id });
    }
    let fired = 0;
    for (const { part, offset } of MUZZLES) {
      if (this.parts.stateOf(part) === PartState.Broken) continue;
      this.launch(world, weapon, offset, 0);
      fired++;
    }
    // With both wings gone the nose gun is all that is left.
    if (fired === 0) this.launch(world, weapon, NOSE_MUZZLE, 0);
  }

  private fireSecondary(world: World): void {
    const weapon = this.loadout.secondary;
    this.secondaryCooldown = weapon.interval;
    this.secondaryAmmo--;
    const side = this.secondaryAmmo % 2 === 0 ? 1 : -1;
    this.launch(world, weapon, missileMuzzle.set(side * 2.4, -0.9, 0.5), this.lockedTargetId);
  }

  private get lockedTargetId(): number {
    return this.targeting.lockProgress >= 1 ? this.targetId : 0;
  }

  private launch(world: World, weapon: WeaponDef, offset: Vector3, targetId: number): void {
    rotateToRef(offset, this.rotation, muzzle).addInPlace(this.position);
    const forwardSpeed = Math.max(
      0,
      Vector3.Dot(this.velocity, forwardToRef(this.flight.heading, scratch)),
    );
    const speed = weapon.speed + forwardSpeed;
    this.aimPoint.subtractToRef(muzzle, direction).normalize();
    this.assistAim(world, muzzle, speed, direction);
    const damage = weapon.damage * (1 + (weapon.ramp ?? 0) * this.heat);
    for (let i = 0; i < weapon.pellets; i++) {
      shotVelocity.copyFrom(direction);
      if (weapon.spread > 0) {
        shotVelocity.addInPlaceFromFloats(
          world.rng.gaussian() * weapon.spread * 0.6,
          world.rng.gaussian() * weapon.spread * 0.6,
          world.rng.gaussian() * weapon.spread * 0.6,
        );
        shotVelocity.normalize();
      }
      shotVelocity.scaleInPlace(speed);
      world.projectiles.fire(weapon, 'player', this.id, muzzle, shotVelocity, damage, targetId);
    }
    world.events.emit('shotFired', {
      shooterId: this.id,
      faction: 'player',
      weapon: weapon.id,
      position: muzzle.clone(),
      direction: direction.clone(),
    });
  }

  /** Bends a shot onto the interception course of the enemy closest to the crosshair. */
  private assistAim(world: World, origin: Vector3, speed: number, shot: Vector3): void {
    const cone = this.loadout.aimAssist * this.assistScale;
    if (cone <= 0) return;
    let best = cone;
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.faction !== 'alien') continue;
      if (!leadPointToRef(origin, speed, entity.position, entity.velocity, lead)) continue;
      lead.subtractInPlace(origin);
      const distance = lead.length();
      if (distance > AIM_RANGE) continue;
      lead.scaleInPlace(1 / distance);
      const angle = Math.acos(clamp(Vector3.Dot(lead, shot), -1, 1));
      if (angle >= best) continue;
      best = angle;
      assisted.copyFrom(lead);
    }
    if (best < cone) shot.copyFrom(assisted);
  }
}

function capsule(
  part: ShipPartId,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  radius: number,
): ColliderShape {
  return {
    kind: 'capsule',
    part,
    from: new Vector3(x0, y0, z0),
    to: new Vector3(x1, y1, z1),
    radius,
  };
}

const NOSE_MUZZLE = new Vector3(0, -0.6, 6.4);
const missileMuzzle = new Vector3();
const scratch = new Vector3();
const probePosition = new Vector3();
const otherVelocity = new Vector3();
const normal = new Vector3();
const point = new Vector3();
const aimForward = new Vector3();
const aimUp = new Vector3();
const aimOrigin = new Vector3();
const aimEnd = new Vector3();
const muzzle = new Vector3();
const direction = new Vector3();
const shotVelocity = new Vector3();
const lead = new Vector3();
const assisted = new Vector3();
