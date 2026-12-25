import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';
import { PartState } from '@/contracts/parts';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { Rng } from '@/core/Rng';

import { leadPointToRef } from './ballistics';
import { Contact, overlapShapes, sweepShapes } from './collision';
import type { ColliderShape } from './collision';
import { Interceptor } from './enemies/Interceptor';
import { PartModel } from './PartModel';
import { PlayerShip } from './PlayerShip';
import { PLAYER_WEAPONS } from './weapons';
import type { WeaponDef } from './weapons';
import { World } from './World';

function createWorld(): { world: World; player: PlayerShip } {
  const world = new World('test');
  const player = world.spawnPlayer(new PlayerShip());
  player.place(Vector3.Zero(), Quaternion.Identity());
  return { world, player };
}

function addRock(world: World, position: Vector3, radius: number, toughness = Infinity): number {
  const id = world.takeId();
  world.obstacles.add({
    id,
    position,
    rotation: Quaternion.Identity(),
    radius,
    shapes: null,
    surface: 'rock',
    variant: 0,
    toughness,
  });
  return id;
}

function run(world: World, seconds: number, change: Partial<PilotCommand> = {}): void {
  const command = { ...createPilotCommand(), ...change };
  for (let i = 0; i < seconds * 60; i++) world.step(command);
}

describe('Rng', () => {
  it('repeats a sequence for the same seed and differs for others', () => {
    const draw = (seed: string): number[] => {
      const rng = new Rng(seed);
      return Array.from({ length: 20 }, () => rng.next());
    };
    expect(draw('helios')).toEqual(draw('helios'));
    expect(draw('helios')).not.toEqual(draw('cryo'));
    const mean = Array.from({ length: 5000 }, (_, i) => new Rng(String(i)).next());
    expect(mean.reduce((a, b) => a + b) / mean.length).toBeCloseTo(0.5, 1);
  });
});

describe('collision', () => {
  const pose = { position: new Vector3(100, 0, 0), rotation: Quaternion.Identity() };
  const contact = new Contact();

  it.each<[string, ColliderShape]>([
    ['sphere', { kind: 'sphere', part: 'a', center: Vector3.Zero(), radius: 5 }],
    [
      'capsule',
      {
        kind: 'capsule',
        part: 'a',
        from: new Vector3(0, -9, 0),
        to: new Vector3(0, 9, 0),
        radius: 5,
      },
    ],
    ['box', { kind: 'box', part: 'a', center: Vector3.Zero(), half: new Vector3(5, 9, 9) }],
  ])('sweeps and overlaps a %s', (_name, shape) => {
    const start = Vector3.Zero();
    const end = new Vector3(200, 0, 0);
    expect(sweepShapes(start, end, 1, [shape], pose, contact)).toBe(true);
    expect(contact.point.x).toBeCloseTo(95, 3);
    expect(contact.normal.x).toBeCloseTo(-1, 3);
    const side = new Vector3(0, 30, 0);
    expect(sweepShapes(side, end.add(side), 1, [shape], pose, contact)).toBe(false);
    expect(overlapShapes(new Vector3(94, 0, 0), 2, [shape], pose, contact)).toBe(true);
    expect(contact.distance).toBeCloseTo(1, 3);
    expect(overlapShapes(new Vector3(90, 0, 0), 2, [shape], pose, contact)).toBe(false);
  });
});

describe('PartModel', () => {
  const create = (): PartModel =>
    new PartModel(
      [
        { id: 'wingL', toughness: 100 },
        { id: 'hull', toughness: 100, isVital: true },
      ],
      { capacity: 50, rechargeDelay: 2, rechargePerSecond: 25 },
    );

  it('breaks parts step by step and lets the rest through to the hull', () => {
    const parts = create();
    expect(parts.damage('wingL', 40).wasShielded).toBe(true);
    expect(parts.damage('wingL', 10 + 40).changes).toEqual([
      { part: 'wingL', previous: PartState.Intact, state: PartState.Scratched },
    ]);
    parts.damage('wingL', 60);
    expect(parts.stateOf('wingL')).toBe(PartState.Broken);
    expect(parts.stateOf('hull')).toBe(PartState.Intact);
    expect(parts.damage('wingL', 200).isFatal).toBe(true);
  });

  it('recharges the shield after a pause, and repair kits lift the worst part', () => {
    const parts = create();
    parts.damage('wingL', 150);
    expect(parts.isShieldUp).toBe(false);
    for (let i = 0; i < 60 * 5; i++) parts.step(1 / 60);
    expect(parts.shield).toBeCloseTo(50);
    expect(parts.repairWorstByOneState()).toEqual({
      part: 'wingL',
      previous: PartState.Broken,
      state: PartState.Critical,
    });
  });
});

describe('World', () => {
  it('shoots a rock apart under the crosshair', () => {
    const { world } = createWorld();
    const id = addRock(world, new Vector3(0, 5, 600), 12, 60);
    let destroyed = 0;
    world.events.on('obstacleDestroyed', () => destroyed++);
    run(world, 2.5, { firePrimary: true, throttle: -1 });
    expect(destroyed).toBe(1);
    expect(world.obstacles.all.has(id)).toBe(false);
  });

  it('bounces off a planet and pays for the speed of the crash', () => {
    const { world, player } = createWorld();
    world.bodies.push({ id: 'planet', position: new Vector3(0, 0, 2300), radius: 2000 });
    let worst = 0;
    world.events.on('collision', ({ impactSpeed }) => (worst = Math.max(worst, impactSpeed)));
    run(world, 4, { throttle: 1 });
    expect(worst).toBeGreaterThan(80);
    expect(player.position.z).toBeLessThan(300);
    expect([...player.parts.ids()].some((id) => player.parts.stateOf(id) > 0)).toBe(true);
  });

  it('dies when it boosts straight into a planet', () => {
    const { world, player } = createWorld();
    world.bodies.push({ id: 'planet', position: new Vector3(0, 0, 3000), radius: 2000 });
    run(world, 4, { boost: true });
    expect(player.isAlive).toBe(false);
  });

  it('never tunnels through a rock at boost speed', () => {
    const { world, player } = createWorld();
    addRock(world, new Vector3(0, 0, 900), 14);
    let touched = false;
    world.events.on('collision', () => (touched = true));
    run(world, 3.2, { boost: true });
    expect(touched).toBe(true);
    expect(player.isAlive).toBe(false);
  });

  it('overheats, locks the gun and recovers', () => {
    const { world, player } = createWorld();
    run(world, 6, { firePrimary: true });
    expect(player.isOverheated || player.heat > 0).toBe(true);
    run(world, 3);
    expect(player.heat).toBe(0);
    expect(player.isOverheated).toBe(false);
  });

  it('lets the rift lance through a whole row of ships, and nothing else', () => {
    const shootAtThree = (weapon: WeaponDef): number => {
      const { world, player } = createWorld();
      const row = [100, 160, 220].map((z) => {
        const ship = world.spawn(new Interceptor());
        ship.teleport(new Vector3(0, 0, z), Quaternion.Identity());
        return ship;
      });
      const course = new Vector3(0, 0, weapon.speed);
      world.projectiles.fire(weapon, 'player', player.id, new Vector3(0, 0, 30), course, 20);
      for (let i = 0; i < 12; i++) world.projectiles.step(world, STEP_SECONDS);
      return row.filter(({ parts }) => [...parts.ids()].some((id) => parts.conditionOf(id) < 1))
        .length;
    };
    expect(shootAtThree(PLAYER_WEAPONS.riftLance)).toBe(3);
    expect(shootAtThree(PLAYER_WEAPONS.pulseCannon)).toBe(1);
  });

  it('makes aliens as tough, and the player as vulnerable, as the mission says', () => {
    const hurt = (hardness: number, bite: number): [alien: number, player: number] => {
      const world = new World('threat');
      world.threat = { hardness, bite };
      const player = world.spawnPlayer(new PlayerShip());
      const ship = world.spawn(new Interceptor());
      ship.parts.damage('hull', 60);
      player.parts.damage('wingL', 30, true);
      return [ship.parts.conditionOf('hull'), player.parts.conditionOf('wingL')];
    };
    expect(hurt(1, 1)).toEqual([0.5, 2 / 3]);
    const [alien, own] = hurt(2, 1.5);
    expect(alien).toBeCloseTo(0.75);
    expect(own).toBeCloseTo(0.5);
  });

  it('refuses a heavy attack without a fair warning', () => {
    const { world } = createWorld();
    const shape = { kind: 'sphere', center: Vector3.Zero(), radius: 30 } as const;
    const warn = (delay: number): unknown =>
      world.telegraphs.warn(world, { ownerId: 0, shape, delay, onLand: () => undefined });
    expect(() => warn(0.5)).toThrow();
    expect(() => warn(1)).not.toThrow();
  });

  it('strikes exactly inside the announced beam', () => {
    const { world, player } = createWorld();
    const strike = (x: number): number =>
      world.strike(
        {
          kind: 'beam',
          origin: new Vector3(x, 0, -500),
          direction: new Vector3(0, 0, 1),
          length: 2000,
          radius: 10,
        },
        20,
        'laser',
        'alien',
        0,
      );
    expect(strike(0)).toBe(1);
    expect(strike(30)).toBe(0);
    player.isUntouchable = true;
    expect(strike(0)).toBe(0);
  });
});

describe('leadPointToRef', () => {
  it('meets a crossing target', () => {
    const lead = new Vector3();
    const target = new Vector3(0, 0, 500);
    const velocity = new Vector3(100, 0, 0);
    expect(leadPointToRef(Vector3.Zero(), 1000, target, velocity, lead)).toBe(true);
    const flight = lead.length() / 1000;
    expect(lead.x).toBeCloseTo(velocity.x * flight, 3);
  });
});
