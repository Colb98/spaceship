import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { leadPointToRef } from '../ballistics';
import { Contact } from '../collision';
import { Entity } from '../Entity';
import {
  clamp,
  damp,
  dampFactor,
  forwardToRef,
  lookRotationToRef,
  rotateToRef,
} from '../mathUtils';
import { steerThrough } from '../PortalSystem';
import type { WeaponDef } from '../weapons';
import type { World } from '../World';

export interface EnemyFlight {
  /** Metres per second. */
  speed: number;
  /** Radians per second. */
  turnRate: number;
  /** Seconds to close 63% of the gap to the wanted speed. */
  thrustResponse: number;
}

/** Steps between two looks around for obstacles and neighbours, spread over the entities. */
const SENSE_INTERVAL = 6;
const LOOK_AHEAD_SECONDS = 1.7;
/** Closer than this nobody bothers to look for a portal, metres. */
const SHORTCUT_RANGE = 900;
/** Ships up to this size are hard to follow with the crosshair, metres. */
const NIMBLE = 20;

/** Common flying, dodging of obstacles and shooting of all alien ships. */
export abstract class EnemyShip extends Entity {
  /** Scrap dropped when destroyed. */
  scrap = 4;
  /** Attack this entity rather than the player: a station, a convoy. 0 for none. */
  preferredPreyId = 0;
  /**
   * What a pilot would go for first: the target counts as this many metres nearer. Minus
   * infinity for something that shots cannot harm.
   */
  priority = 0;
  /** Seconds left during which an EMP keeps the ship from thinking. */
  stunned = 0;

  /** Takes portals to get to a prey that is far away. Off for ships that flee through them. */
  protected readonly followsThroughPortals: boolean = true;

  /** Share of a stun that works on this ship. Bosses shrug most of it off. */
  readonly stunFactor: number = 1;
  protected abstract readonly flight: EnemyFlight;
  private readonly avoid = new Vector3();
  private senseCountdown = 0;

  constructor(kind: string) {
    super(kind, 'alien');
  }

  step(world: World, dt: number): void {
    if (this.stunned > 0) {
      this.stunned -= dt;
      this.velocity.scaleInPlace(1 - dampFactor(1.5, dt));
    } else {
      this.think(world, dt);
    }
    this.position.addInPlaceFromFloats(
      this.velocity.x * dt,
      this.velocity.y * dt,
      this.velocity.z * dt,
    );
    this.leaveObstacles(world);
  }

  /** Knocks the ship out for a while and calls off its announced attacks. */
  stun(world: World, seconds: number): void {
    this.stunned = Math.max(this.stunned, seconds * this.stunFactor);
    world.telegraphs.cancelOwner(world, this.id);
    world.director.endAttack(this.id);
  }

  override onDestroyed(world: World): void {
    world.pickups.drop(world, 'scrap', this.scrap, this.position, this.velocity);
    world.director.endAttack(this.id);
  }

  /** Decides where to fly and whether to shoot. Ends with a call to `fly`. */
  protected abstract think(world: World, dt: number): void;

  /** Turns towards `direction` and flies along the nose, keeping clear of everything. */
  protected fly(world: World, direction: Vector3, cruise: number, dt: number): void {
    // Small ships are as nimble as the mission and the difficulty want them.
    const agility = this.boundingRadius < NIMBLE ? world.agility : 1;
    const speed = cruise * agility;
    if (--this.senseCountdown <= 0) {
      this.senseCountdown = SENSE_INTERVAL;
      this.sense(world);
    }
    wanted.copyFrom(direction);
    this.takeShortcut(world, wanted);
    wanted.normalize().addInPlace(this.avoid);
    if (wanted.lengthSquared() < 1e-4) forwardToRef(this.rotation, wanted);
    wanted.normalize();

    forwardToRef(this.rotation, nose);
    // Leaning into the turn makes the flight look alive; the lean fades when flying straight.
    up.set(0, 1, 0).addInPlace(wanted.subtractToRef(nose, scratch).scaleInPlace(2.6));
    lookRotationToRef(wanted, up.normalize(), target);
    const angle = 2 * Math.acos(clamp(Math.abs(Quaternion.Dot(this.rotation, target)), 0, 1));
    if (angle > 1e-4) {
      const eased = Math.min(this.flight.turnRate * agility, angle * 4.5);
      Quaternion.SlerpToRef(
        this.rotation,
        target,
        Math.min(1, (eased * dt) / angle),
        this.rotation,
      );
      this.rotation.normalize();
    }

    forwardToRef(this.rotation, nose);
    const current = Vector3.Dot(this.velocity, nose);
    const next = damp(current, speed, this.flight.thrustResponse, dt);
    // What is left of the old course dies away: a short slide in turns.
    const slide = 1 - dampFactor(0.35, dt);
    this.velocity.set(
      (this.velocity.x - nose.x * current) * slide + nose.x * next,
      (this.velocity.y - nose.y * current) * slide + nose.y * next,
      (this.velocity.z - nose.z * current) * slide + nose.z * next,
    );
  }

  /** Heads for a portal instead when that is the shorter way to the prey. */
  private takeShortcut(world: World, course: Vector3): void {
    if (world.portals.active.length === 0 || !this.followsThroughPortals) return;
    const prey = this.findPrey(world);
    if (!prey || Vector3.Distance(prey.position, this.position) < SHORTCUT_RANGE) return;
    const way = world.portals.shortcut(world, this.position, prey.position);
    if (way && this.boundingRadius < way.portal.radius * 0.7) {
      steerThrough(way.entry, this.position, course);
    }
  }

  /** Fires from `muzzle` (local space) at a target, leading it, with a spread by difficulty. */
  protected fireAt(
    world: World,
    weapon: WeaponDef,
    muzzle: Vector3,
    prey: Entity,
    error: number,
  ): void {
    rotateToRef(muzzle, this.rotation, origin).addInPlace(this.position);
    if (!leadPointToRef(origin, weapon.speed, prey.position, prey.velocity, aim)) {
      aim.copyFrom(prey.position);
    }
    aim.subtractInPlace(origin);
    const distance = aim.length();
    const spread = error * world.director.aimError * distance;
    aim.addInPlaceFromFloats(
      world.rng.gaussian() * spread,
      world.rng.gaussian() * spread,
      world.rng.gaussian() * spread,
    );
    aim.normalize();
    aim.scaleToRef(weapon.speed, shot);
    world.projectiles.fire(weapon, this.faction, this.id, origin, shot, weapon.damage, prey.id);
    world.events.emit('shotFired', {
      shooterId: this.id,
      faction: this.faction,
      weapon: weapon.id,
      position: origin.clone(),
      direction: aim.clone(),
    });
  }

  /** Cosine of the angle between the nose and a point. */
  protected facing(point: Vector3): number {
    point.subtractToRef(this.position, scratch).normalize();
    return Vector3.Dot(scratch, forwardToRef(this.rotation, nose));
  }

  /** The nearest thing worth attacking: the player, allies, stations. */
  protected findPrey(world: World): Entity | null {
    for (const entity of world.entities) {
      if (entity.isAlive && entity.kind === 'decoy') return entity;
    }
    if (this.preferredPreyId !== 0) {
      const preferred = world.entity(this.preferredPreyId);
      if (preferred?.isAlive) return preferred;
    }
    const { player, visibility } = world;
    if (!player?.isAlive) return null;
    return visibility?.playerSeenFrom(this.position, player) ?? player;
  }

  private sense(world: World): void {
    this.avoid.setAll(0);
    const speed = this.velocity.length();
    this.position.addToRef(this.velocity.scaleToRef(LOOK_AHEAD_SECONDS, scratch), ahead);
    const clearance = this.boundingRadius * 1.4 + 4;
    const rock = world.obstacles.sweep(this.position, ahead, clearance, contact);
    // Between walls the middle of an obstacle says nothing about the way out: its face does.
    if (rock?.shapes && rock.shapes.length > 1) {
      this.avoid.addInPlace(contact.normal.scaleToRef(2.4 - 1.4 * contact.distance, scratch));
    } else if (rock) {
      this.pushAway(rock.position, rock.radius + clearance, 1.6 - contact.distance);
    }
    for (const body of world.bodies) {
      const margin = body.radius + clearance + speed * 1.2;
      if (Vector3.DistanceSquared(this.position, body.position) > margin * margin) continue;
      this.pushAway(body.position, margin, 1.8);
    }
    for (const other of world.entities) {
      if (other === this || !other.isAlive) continue;
      const keep = (this.boundingRadius + other.boundingRadius) * 1.5 + 6;
      const distance = Vector3.Distance(this.position, other.position);
      if (distance > keep || distance < 1e-3) continue;
      this.position.subtractToRef(other.position, scratch);
      this.avoid.addInPlace(scratch.scaleInPlace((1.4 * (1 - distance / keep)) / distance));
    }
  }

  /** Steers sideways around a sphere rather than back from it. */
  private pushAway(center: Vector3, radius: number, strength: number): void {
    this.position.subtractToRef(center, scratch);
    const along = Vector3.Dot(scratch, this.velocity) / Math.max(1, this.velocity.lengthSquared());
    scratch.addInPlaceFromFloats(
      -this.velocity.x * along * 0.8,
      -this.velocity.y * along * 0.8,
      -this.velocity.z * along * 0.8,
    );
    const length = scratch.length();
    if (length < 1e-3) scratch.set(0, 1, 0);
    else scratch.scaleInPlace(1 / length);
    const urgency = clamp(1.5 - length / radius, 0.5, 1.5);
    this.avoid.addInPlace(scratch.scaleInPlace(strength * urgency));
  }

  private leaveObstacles(world: World): void {
    const radius = this.boundingRadius * 0.6;
    const rock = world.obstacles.overlap(this.position, radius, contact);
    if (rock) this.position.addInPlace(contact.normal.scaleToRef(contact.distance, scratch));
    for (const body of world.bodies) {
      this.position.subtractToRef(body.position, scratch);
      const distance = scratch.length();
      const reach = body.radius + radius;
      if (distance < reach) this.position.addInPlace(scratch.scaleInPlace(reach / distance - 1));
    }
  }
}

const wanted = new Vector3();
const nose = new Vector3();
const up = new Vector3();
const scratch = new Vector3();
const target = new Quaternion();
const origin = new Vector3();
const aim = new Vector3();
const shot = new Vector3();
const ahead = new Vector3();
const contact = new Contact();
