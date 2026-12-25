import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { STEP_SECONDS } from '@/core/FixedLoop';

import { BASE_FLIGHT_STATS, FlightModel, INTACT_CONDITION } from './FlightModel';
import { forwardToRef, rightToRef } from './mathUtils';

function createFlight(): FlightModel {
  const flight = new FlightModel({ ...BASE_FLIGHT_STATS });
  flight.reset(Vector3.Zero(), Quaternion.Identity());
  return flight;
}

function run(
  flight: FlightModel,
  seconds: number,
  change: Partial<ReturnType<typeof createPilotCommand>> = {},
): void {
  const command = { ...createPilotCommand(), ...change };
  for (let t = 0; t < seconds; t += STEP_SECONDS) flight.step(command, STEP_SECONDS);
}

const forward = new Vector3();
const right = new Vector3();

describe('FlightModel', () => {
  it('turns right for positive yaw and up for positive pitch', () => {
    const flight = createFlight();
    run(flight, 0.5, { aimYaw: 0.01 });
    expect(forwardToRef(flight.heading, forward).x).toBeGreaterThan(0.1);
    const other = createFlight();
    run(other, 0.5, { aimPitch: 0.01 });
    expect(forwardToRef(other.heading, forward).y).toBeGreaterThan(0.1);
  });

  it('dips the right wing when turning right', () => {
    const flight = createFlight();
    run(flight, 0.4, { aimYaw: 0.03 });
    expect(rightToRef(flight.rotation, right).y).toBeLessThan(-0.2);
  });

  it('brings the nose onto a flicked aim within 0.45 s', () => {
    const flight = createFlight();
    flight.step({ ...createPilotCommand(), aimYaw: 0.5 }, STEP_SECONDS);
    run(flight, 0.45);
    forwardToRef(flight.aim, forward);
    const off = Math.acos(Vector3.Dot(forward, forwardToRef(flight.heading, right)));
    expect(off).toBeLessThan(0.05);
  });

  it('completes a half turn in 1.4 to 2.2 s', () => {
    const flight = createFlight();
    const command = { ...createPilotCommand(), aimYaw: 0.2 };
    let time = 0;
    while (forwardToRef(flight.heading, forward).z > -0.99 && time < 5) {
      flight.step(command, STEP_SECONDS);
      time += STEP_SECONDS;
    }
    expect(time).toBeGreaterThan(1.4);
    expect(time).toBeLessThan(2.2);
  });

  it('reaches full speed and boosts well past it', () => {
    const flight = createFlight();
    run(flight, 4, { throttle: 1 });
    expect(flight.velocity.length()).toBeCloseTo(BASE_FLIGHT_STATS.maxSpeed, 0);
    run(flight, 1.5, { boost: true });
    expect(flight.velocity.length()).toBeGreaterThan(BASE_FLIGHT_STATS.boostSpeed * 0.95);
    expect(flight.fuel).toBeLessThan(BASE_FLIGHT_STATS.fuelCapacity);
  });

  it('dodges about three ship widths to the side and is untouchable at the start', () => {
    const flight = createFlight();
    flight.step({ ...createPilotCommand(), dodge: true, strafe: 1 }, STEP_SECONDS);
    expect(flight.isUntouchable).toBe(true);
    run(flight, 0.6);
    expect(flight.position.x).toBeGreaterThan(35);
    expect(flight.position.x).toBeLessThan(80);
    expect(flight.isUntouchable).toBe(false);
  });

  it('levels the horizon after a roll', () => {
    const flight = createFlight();
    run(flight, 0.4, { roll: 1 });
    expect(Math.abs(rightToRef(flight.heading, right).y)).toBeGreaterThan(0.5);
    run(flight, 12);
    expect(Math.abs(rightToRef(flight.heading, right).y)).toBeLessThan(0.05);
  });

  it('turns slower towards a broken wing', () => {
    const turned = (turnLeft: number, aimYaw: number): number => {
      const flight = createFlight();
      flight.condition = { ...INTACT_CONDITION, turnLeft };
      run(flight, 0.8, { aimYaw });
      return Math.abs(Math.atan2(forwardToRef(flight.heading, forward).x, forward.z));
    };
    expect(turned(0.55, -0.1)).toBeLessThan(turned(1, -0.1) * 0.7);
    expect(turned(0.55, 0.1)).toBeCloseTo(turned(1, 0.1), 5);
  });
});
