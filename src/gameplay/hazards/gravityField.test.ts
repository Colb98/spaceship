import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { STEP_SECONDS } from '@/core/FixedLoop';

import { PlayerShip } from '../PlayerShip';
import { World } from '../World';
import { Interceptor } from '../enemies/Interceptor';
import { GravityField } from './GravityField';

const WELL = { position: Vector3.Zero(), core: 40, reach: 800, strength: 74, slowest: 0.3 };

/** A world with one well in the middle and the ship at `at`, looking along `ahead`. */
function scene(at: Vector3, ahead: Vector3): { world: World; ship: PlayerShip } {
  const world = new World('wells');
  const ship = world.spawnPlayer(new PlayerShip());
  ship.position.copyFrom(at);
  ship.velocity.copyFrom(ahead);
  GravityField.of(world).open(WELL);
  return { world, ship };
}

describe('gravity field', () => {
  it('slows time towards the core, and not at all outside', () => {
    const { world } = scene(new Vector3(0, 0, 3000), Vector3.Zero());
    const paces = [900, 450, 250, 100, 45].map((x) => world.paceAt(new Vector3(x, 0, 0)));
    expect(paces[0]).toBe(1);
    for (let i = 1; i < paces.length; i++) {
      expect(paces[i]).toBeLessThanOrEqual(paces[i - 1] ?? 0);
    }
    expect(paces.at(-1)).toBeCloseTo(WELL.slowest, 1);
  });

  it('never slows the player down', () => {
    const { world, ship } = scene(new Vector3(90, 0, 0), Vector3.Zero());
    expect(world.slowTime?.paceOf(ship)).toBe(1);
  });

  it('shows others at the speed at which they really move, so that a lead marker is right', () => {
    const { world } = scene(new Vector3(0, 0, 3000), Vector3.Zero());
    const foe = new Interceptor();
    foe.position.set(120, 0, 0);
    foe.velocity.set(0, 0, 80);
    world.spawn(foe);
    for (let i = 0; i < 20; i++) {
      const before = foe.position.clone();
      world.step(createPilotCommand());
      const moved = foe.position.subtract(before).scale(1 / STEP_SECONDS);
      expect(Vector3.Distance(moved, foe.velocity)).toBeLessThan(foe.velocity.length() * 0.2 + 4);
    }
  });

  it('flings a ship that passes close by, and fills its tank a little', () => {
    const { world, ship } = scene(new Vector3(150, 0, -500), new Vector3(0, 0, 170));
    const field = GravityField.of(world);
    ship.flight.fuel = 30;
    let fastest = 0;
    for (let i = 0; i < 60 * 8; i++) {
      world.step({ ...createPilotCommand(), throttle: 1 });
      fastest = Math.max(fastest, ship.velocity.length());
    }
    expect(field.passes).toBeGreaterThanOrEqual(1);
    expect(fastest).toBeGreaterThan(ship.loadout.flight.maxSpeed * 1.3);
    expect(ship.flight.fuel).toBeGreaterThan(30);
    expect(ship.flight.fuel).toBeLessThanOrEqual(ship.flight.stats.fuelCapacity);
  });

  it('gives the speed back once the ship has left', () => {
    const { world, ship } = scene(new Vector3(150, 0, -500), new Vector3(0, 0, 170));
    for (let i = 0; i < 60 * 40; i++) world.step({ ...createPilotCommand(), throttle: 1 });
    expect(GravityField.of(world).sling).toBe(0);
    expect(ship.flight.stats.maxSpeed).toBeCloseTo(ship.loadout.flight.maxSpeed, 5);
  });

  it('crushes in small bites: a core never breaks a part at one blow', () => {
    const { world, ship } = scene(new Vector3(10, 0, 0), Vector3.Zero());
    let worst = 0;
    let bites = 0;
    world.events.on('hit', ({ targetId, severity }) => {
      if (targetId !== ship.id) return;
      worst = Math.max(worst, severity * 90);
      bites++;
    });
    for (let i = 0; i < 60; i++) world.step(createPilotCommand());
    expect(bites).toBeGreaterThan(1);
    expect(worst).toBeLessThan(18);
  });
});
