import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState, SHIP_PARTS } from '@/contracts/parts';

import { forwardToRef, smoothstep } from './mathUtils';
import type { PlayerShip } from './PlayerShip';
import type { Station } from './Station';
import type { World } from './World';

export const DOCK_RANGE = 260;
const APPROACH_SECONDS = 2.4;
const REPAIR_SECONDS_PER_STEP = 0.7;
const FUEL_PER_SECOND = 45;
const LEAVE_SPEED = 95;

/** Flies the ship into the bay, has it serviced, and sends it out again. */
export class Docking {
  phase: 'approach' | 'service' = 'approach';
  private time = 0;
  private repairTime = 0;
  private readonly startPosition: Vector3;
  private readonly startRotation: Quaternion;

  constructor(
    readonly station: Station,
    ship: PlayerShip,
  ) {
    this.startPosition = ship.position.clone();
    this.startRotation = ship.flight.heading.clone();
  }

  /** Returns false when the ship is free again. */
  step(world: World, ship: PlayerShip, wantsToLeave: boolean, dt: number): boolean {
    const { station } = this;
    if (!station.isAlive) return false;
    this.time += dt;
    if (this.phase === 'approach') {
      const share = smoothstep(0, APPROACH_SECONDS, this.time);
      place.copyFrom(ship.position);
      // Swing in through the open lane in front of the bay, not through its walls.
      forwardToRef(station.dockRotation, lane).scaleInPlace(130).addInPlace(station.dockPosition);
      bezierToRef(this.startPosition, lane, station.dockPosition, share, ship.position);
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
    const isDone = station.service === 'repair' ? this.repair(world, ship, dt) : refuel(ship, dt);
    if (!isDone && !wantsToLeave) return true;
    forwardToRef(station.dockRotation, ship.velocity).scaleInPlace(LEAVE_SPEED);
    world.events.emit('undocked', { stationId: station.id });
    return false;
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

function bezierToRef(from: Vector3, over: Vector3, to: Vector3, t: number, out: Vector3): void {
  const a = (1 - t) * (1 - t);
  const b = 2 * t * (1 - t);
  const c = t * t;
  out.set(
    from.x * a + over.x * b + to.x * c,
    from.y * a + over.y * b + to.y * c,
    from.z * a + over.z * b + to.z * c,
  );
}

const place = new Vector3();
const lane = new Vector3();
const attitude = new Quaternion();
