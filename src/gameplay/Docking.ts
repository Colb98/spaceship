import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState, SHIP_PARTS } from '@/contracts/parts';

import { forwardToRef, smoothstep, upToRef } from './mathUtils';
import type { PlayerShip } from './PlayerShip';
import type { Station } from './Station';
import type { World } from './World';

export const DOCK_RANGE = 260;
const APPROACH_SECONDS = 2.4;
/**
 * Every stop lasts at least this long, also with a full tank: the ship settles into the clamps, is
 * looked after, rests for a moment, and only then leaves.
 */
const SHORTEST_STOP = 3.6;
/** Nothing flows before the ship has come to rest. */
const SETTLE_SECONDS = 0.7;
/** Between the end of the work and the start of the engines. */
const REST_SECONDS = 0.9;
/** Metres that the ship sinks into the clamps, and swings back. */
const SINK = 0.9;
const REPAIR_SECONDS_PER_STEP = 0.7;
const FUEL_PER_SECOND = 45;
const LEAVE_SPEED = 150;
/** Setting of the throttle on the way out. */
const LEAVE_THROTTLE = 0.6;
const LEAVE_ACCELERATION = 110;

/** Flies the ship into the bay, has it serviced, and sends it out again. */
export class Docking {
  phase: 'approach' | 'service' | 'leave' = 'approach';
  private time = 0;
  private repairTime = 0;
  /** Time in the bay at which the work was done. */
  private doneAt = Infinity;
  private readonly startPosition: Vector3;
  private readonly startRotation: Quaternion;
  private readonly around: Vector3;
  private readonly lane: Vector3;

  constructor(
    readonly station: Station,
    ship: PlayerShip,
  ) {
    this.startPosition = ship.position.clone();
    this.startRotation = ship.flight.heading.clone();
    // Swing in through the open lane in front of the bay, and around the station when coming
    // from behind, never through its walls.
    forwardToRef(station.dockRotation, out);
    const reach = station.boundingRadius;
    this.lane = station.dockPosition.add(out.scale(reach * 1.6));
    const offset = this.startPosition.subtract(station.position);
    const behind = -Vector3.Dot(offset, out);
    const side = offset.add(out.scale(behind));
    if (side.lengthSquared() < 1) side.copyFrom(Vector3.UpReadOnly);
    side.normalize();
    const detour = smoothstep(-reach, reach * 0.4, behind);
    this.around = Vector3.Lerp(
      Vector3.Lerp(this.startPosition, this.lane, 0.5),
      station.position.add(side.scale(reach * 3)),
      detour,
    );
  }

  /** Returns false when the ship is free again. */
  step(world: World, ship: PlayerShip, wantsToLeave: boolean, dt: number): boolean {
    const { station } = this;
    if (!station.isAlive) return false;
    this.time += dt;
    if (this.phase === 'approach') {
      const share = smoothstep(0, APPROACH_SECONDS, this.time);
      place.copyFrom(ship.position);
      bezierToRef(
        this.startPosition,
        this.around,
        this.lane,
        station.dockPosition,
        share,
        ship.position,
      );
      ship.position.subtractToRef(place, ship.velocity).scaleInPlace(1 / dt);
      Quaternion.SlerpToRef(this.startRotation, station.dockRotation, share, attitude);
      ship.holdAttitude(attitude);
      if (this.time >= APPROACH_SECONDS) {
        this.phase = 'service';
        this.time = 0;
        ship.velocity.setAll(0);
        world.events.emit('docked', { stationId: station.id, service: station.service });
      }
      return true;
    }
    if (this.phase === 'service') {
      this.settle(ship);
      if (this.time > SETTLE_SECONDS && this.doneAt === Infinity) {
        const isDone =
          station.service === 'repair' ? this.repair(world, ship, dt) : refuel(ship, dt);
        if (isDone) this.doneAt = this.time;
      }
      const isRested = this.time > Math.max(SHORTEST_STOP, this.doneAt + REST_SECONDS);
      if (isRested || wantsToLeave) {
        this.phase = 'leave';
        ship.flight.throttle = LEAVE_THROTTLE;
      }
      return true;
    }
    // Carry the ship clear of the walls before handing the controls back.
    forwardToRef(station.dockRotation, out);
    const speed = Math.min(LEAVE_SPEED, Vector3.Dot(ship.velocity, out) + LEAVE_ACCELERATION * dt);
    out.scaleToRef(speed, ship.velocity);
    ship.position.addInPlace(ship.velocity.scaleToRef(dt, place));
    if (Vector3.Distance(ship.position, station.dockPosition) < station.boundingRadius * 1.2) {
      return true;
    }
    world.events.emit('undocked', { stationId: station.id });
    return false;
  }

  /** The weight of the ship comes down on the clamps: it gives way and swings out. */
  private settle(ship: PlayerShip): void {
    // Engines off: nobody works on a ship under power.
    ship.flight.throttle = 0;
    const swing = Math.exp(-this.time * 3.2) * Math.sin(this.time * 7.5);
    upToRef(this.station.dockRotation, out);
    out.scaleInPlace(-SINK * swing).addToRef(this.station.dockPosition, ship.position);
  }

  private repair(world: World, ship: PlayerShip, dt: number): boolean {
    this.repairTime += dt;
    if (this.repairTime < REPAIR_SECONDS_PER_STEP) return false;
    this.repairTime = 0;
    const change = ship.parts.repairWorstByOneState();
    if (change) {
      world.events.emit('partChanged', {
        entityId: ship.id,
        position: ship.position.clone(),
        ...change,
      });
    }
    return SHIP_PARTS.every((part) => ship.parts.stateOf(part) === PartState.Intact);
  }
}

function refuel(ship: PlayerShip, dt: number): boolean {
  const { flight } = ship;
  const { fuelCapacity } = flight.stats;
  flight.fuel = Math.min(fuelCapacity, flight.fuel + FUEL_PER_SECOND * dt);
  ship.secondaryAmmo = ship.loadout.secondaryAmmo;
  return flight.fuel >= fuelCapacity;
}

function bezierToRef(
  a: Vector3,
  b: Vector3,
  c: Vector3,
  d: Vector3,
  t: number,
  result: Vector3,
): void {
  const s = 1 - t;
  const wa = s * s * s;
  const wb = 3 * s * s * t;
  const wc = 3 * s * t * t;
  const wd = t * t * t;
  result.set(
    a.x * wa + b.x * wb + c.x * wc + d.x * wd,
    a.y * wa + b.y * wb + c.y * wc + d.y * wd,
    a.z * wa + b.z * wb + c.z * wc + d.z * wd,
  );
}

const place = new Vector3();
const out = new Vector3();
const attitude = new Quaternion();
