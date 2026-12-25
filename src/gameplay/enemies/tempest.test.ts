import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';

import { GasCollector } from '../GasCollector';
import { Storm } from '../hazards/Storm';
import { PlayerShip } from '../PlayerShip';
import { World } from '../World';
import type { Difficulty } from '../CombatDirector';
import { LightningRod, RodRing } from './LightningRod';
import { createRiderPair } from './StormRider';
import { TempestPair } from './TempestTwins';
import type { TempestTwin } from './TempestTwins';

const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

function createArena(
  place: Vector3,
  difficulty: Difficulty = 'normal',
): {
  world: World;
  player: PlayerShip;
} {
  const world = new World('storm', difficulty);
  const player = world.spawnPlayer(new PlayerShip());
  player.place(place, Quaternion.Identity());
  return { world, player };
}

function wait(world: World, seconds: number): void {
  const command = { ...createPilotCommand(), throttle: -1 };
  for (let i = 0; i < Math.round(seconds * 60); i++) world.step(command);
}

function shoot(world: World, twin: TempestTwin, amount: number): void {
  const away = Vector3.Forward();
  const id = world.player?.id ?? 0;
  world.damageEntity(twin, 'hull', amount, 'plasma', twin.position, away, away.scale(-1), id);
}

describe('Storm', () => {
  it('strikes the largest metal object near a full cloud', () => {
    const { world, player } = createArena(at(0, 0, 0));
    const tower = world.spawn(new GasCollector(at(300, -400, 0), 0));
    world.hazards.push(new Storm({ clouds: [{ at: at(200, 200, 0), charge: 1 }] }));
    const whole = tower.parts.conditionOf('hull');
    wait(world, 0.1);
    const [bolt] = world.telegraphs.active;
    expect(bolt?.shape.kind).toBe('beam');
    wait(world, 2);
    expect(tower.parts.conditionOf('hull')).toBeLessThan(whole);
    expect(player.parts.shield).toBe(player.parts.shieldSpec?.capacity);
  });

  it('fills the shield of a ship in a cloud, which then draws the bolt itself', () => {
    const { world, player } = createArena(at(0, 0, 0));
    const tower = world.spawn(new GasCollector(at(0, -500, 0), 0));
    const storm = new Storm({ clouds: [{ at: at(0, 0, 0), charge: 0.9, radius: 160 }] });
    world.hazards.push(storm);
    player.parts.shield = 0;
    let rose = 0;
    world.events.on('shieldChanged', ({ isUp }) => (rose += isUp ? 1 : 0));
    wait(world, 0.7);
    expect(rose).toBe(1);
    expect(player.parts.shield).toBeGreaterThan(10);
    expect(storm.clouds[0]?.charge).toBeLessThan(0.7);
    // The static stays on the hull for a moment and calls the rest of the charge down.
    player.place(at(0, 0, -400), Quaternion.Identity());
    wait(world, 1);
    expect(world.telegraphs.active).toHaveLength(1);
    wait(world, 2);
    expect(storm.struck.get('player')).toBe(1);
    expect(tower.parts.conditionOf('hull')).toBe(1);
  });

  it('pushes the ship sideways in gusts', () => {
    const { world, player } = createArena(at(0, 0, 0));
    const storm = new Storm({ clouds: [], gusts: { calm: [1, 2], push: 200 } });
    world.hazards.push(storm);
    let drift = 0;
    let hasWarned = false;
    for (let i = 0; i < 60 * 14; i++) {
      world.step(createPilotCommand());
      hasWarned ||= storm.isGustComing && storm.windStrength < 0.2;
      drift = Math.max(drift, Math.hypot(player.velocity.x, player.velocity.y));
    }
    expect(hasWarned).toBe(true);
    expect(drift).toBeGreaterThan(30);
    expect(drift).toBeLessThan(110);
  });
});

describe('Stormcallers of the storm', () => {
  it('run to the next pair when they are left alone, and join it', () => {
    const { world } = createArena(at(0, 3000, 0));
    const first = createRiderPair();
    const second = createRiderPair();
    first.forEach((ship, i) => {
      ship.teleport(at(i * 100, 0, 0));
      world.spawn(ship);
    });
    second.forEach((ship, i) => {
      ship.teleport(at(i * 200, 0, 1800));
      ship.guards = at(0, 0, 1800);
      world.spawn(ship);
    });
    world.destroy(first[0]);
    first[1].refuge = at(0, 0, 1800);
    expect(first[1].isRunning).toBe(true);
    wait(world, 9);
    expect(first[1].hasJoined).toBe(true);
    expect(second).toContain(first[1].partner);
  });
});

describe('Lightning rods', () => {
  it('open only after the lightning has left them', () => {
    const { world } = createArena(at(0, 0, -2500));
    const rods = [new LightningRod(), new LightningRod()];
    rods.forEach((rod, i) => {
      rod.teleport(at(i * 900, 0, 0));
      world.spawn(rod);
    });
    world.hazards.push(new RodRing(rods));
    expect(rods.some(({ isOpen }) => isOpen)).toBe(false);
    let openedAt = -1;
    let landedAt = -1;
    world.events.on('telegraphEnded', () => (landedAt = world.time));
    for (let i = 0; i < 60 * 12 && openedAt < 0; i++) {
      world.step(createPilotCommand());
      if (rods.some(({ isOpen }) => isOpen)) openedAt = world.time;
    }
    expect(openedAt).toBeGreaterThan(0);
    expect(openedAt).toBe(landedAt);
    expect(rods.filter(({ isOpen }) => isOpen)).toHaveLength(1);
  });
});

describe('Tempest Twins', () => {
  function createTwins(): { world: World; pair: TempestPair } {
    const { world, player } = createArena(at(0, 0, 0));
    const storm = new Storm({ clouds: [] });
    const pair = new TempestPair(storm);
    pair.enter(world, [at(700, 0, 900), at(-700, 0, 900)]);
    player.parts.damageScale = 0;
    wait(world, 0.1);
    return { world, pair };
  }

  it('can only be hurt where the shield is not, and the shield changes sides', () => {
    const { world, pair } = createTwins();
    const { gale, surge } = pair;
    expect(pair.holder).toBe(gale);
    shoot(world, gale, 500);
    shoot(world, surge, 500);
    expect(gale.parts.conditionOf('hull')).toBe(1);
    expect(surge.parts.conditionOf('hull')).toBeLessThan(1);
    for (let i = 0; i < 60 * 30 && pair.holder !== surge; i++) world.step(createPilotCommand());
    expect(pair.holder).toBe(surge);
    expect(gale.isShielded).toBe(false);
  });

  it('come back when only one falls, ten seconds later', () => {
    const { world, pair } = createTwins();
    const { gale, surge } = pair;
    shoot(world, surge, 9999);
    expect(surge.isAlive).toBe(true);
    expect(surge.isDown).toBe(true);
    // Whoever is left stands without a shield: this is the time to strike.
    expect(gale.isShielded).toBe(false);
    wait(world, 9.5);
    expect(surge.isDown).toBe(true);
    wait(world, 1);
    expect(surge.isDown).toBe(false);
    expect(surge.parts.conditionOf('hull')).toBeCloseTo(0.35);
    expect(pair.fallen).toBeNull();
  });

  it('die together when the second falls in time', () => {
    const { world, pair } = createTwins();
    const { gale, surge } = pair;
    let explosions = 0;
    world.events.on('explosion', () => explosions++);
    shoot(world, surge, 9999);
    wait(world, 6);
    shoot(world, gale, 9999);
    expect(gale.isAlive).toBe(false);
    expect(surge.isAlive).toBe(false);
    expect(explosions).toBe(2);
  });
});
