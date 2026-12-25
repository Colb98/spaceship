import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';

import type { Difficulty } from './CombatDirector';
import { Broodmother } from './enemies/Broodmother';
import { Interceptor } from './enemies/Interceptor';
import { Jammer } from './enemies/Jammer';
import { PracticeDrone } from './enemies/PracticeDrone';
import { PlayerShip } from './PlayerShip';
import { weakSpotsToRef } from './weakSpots';
import { World } from './World';

const idle = createPilotCommand();

const angleBetween = (a: Vector3, b: Vector3): number =>
  Math.acos(Math.min(1, Vector3.Dot(a.normalizeToNew(), b.normalizeToNew())));

/** A drone that crosses the line of sight, `off` radians beside the crosshair. */
function range(difficulty: Difficulty, off: number): { world: World; player: PlayerShip } {
  const world = new World('range', difficulty);
  const player = world.spawnPlayer(new PlayerShip());
  player.place(Vector3.Zero(), Quaternion.Identity());
  player.flight.throttle = 0;
  const place = new Vector3(Math.sin(off) * 300, 3, Math.cos(off) * 300);
  const drone = new PracticeDrone(place, place.add(new Vector3(0, 0, 500)), 0);
  drone.teleport(place);
  world.spawn(drone);
  return { world, player };
}

/** Angle between the first shot and the way to the drone. */
function miss(difficulty: Difficulty, off: number): number {
  const { world } = range(difficulty, off);
  world.step(idle);
  let angle = Infinity;
  world.events.on('shotFired', ({ position, direction }) => {
    const target = world.entities.find((entity) => entity instanceof PracticeDrone);
    if (target) angle = angleBetween(direction, target.position.subtract(position));
  });
  world.step({ ...idle, firePrimary: true });
  return angle;
}

describe('aim assist', () => {
  it('bends shots on easy that are lost on hard', () => {
    expect(miss('easy', 0.055)).toBeLessThan(0.005);
    expect(miss('normal', 0.03)).toBeLessThan(0.005);
    expect(miss('normal', 0.06)).toBeGreaterThan(0.03);
    expect(miss('hard', 0.03)).toBeGreaterThan(0.015);
  });

  it('is gone when the player turns it off', () => {
    const { world, player } = range('easy', 0.03);
    player.assistScale = 0;
    for (let i = 0; i < 4; i++) world.step(idle);
    const before = player.flight.aim.clone();
    world.step(idle);
    expect(Quaternion.Dot(before, player.flight.aim)).toBeCloseTo(1, 9);
    expect(player.assist.marginOf(world)).toBe(0);
  });

  it('lets the view follow a passing target, and the more the easier the game is', () => {
    const turned = (difficulty: Difficulty): number => {
      const { world, player } = range(difficulty, 0);
      const target = world.entities.find((entity) => entity instanceof PracticeDrone);
      for (let i = 0; i < 30; i++) {
        target?.teleport(new Vector3(i * 0.8, 3, 300));
        target?.velocity.set(48, 0, 0);
        world.step(idle);
      }
      return 2 * Math.asin(Math.abs(player.flight.aim.y));
    };
    const [easy, normal, hard] = [turned('easy'), turned('normal'), turned('hard')];
    expect(easy).toBeGreaterThan(normal * 1.3);
    expect(normal).toBeGreaterThan(0.01);
    expect(hard).toBeCloseTo(0, 5);
  });

  it('goes for the open parts of large ships, and never for their armour', () => {
    const world = new World('a', 'easy');
    const player = world.spawnPlayer(new PlayerShip());
    const jammer = world.spawn(new Jammer(new Vector3(0, 0, 420)));
    // Towards the core, which is still shut: the nearest dish is far off, so nothing is bent.
    player.place(new Vector3(0, -34, 0), Quaternion.Identity());
    world.step(idle);
    expect(player.assist.focus?.part ?? null).not.toBe('core');
    player.place(new Vector3(33, 22, 0), Quaternion.Identity());
    world.step(idle);
    expect(player.assist.focus?.entity).toBe(jammer);
    expect(player.assist.focus?.part).toBe('dish_2');
  });
});

describe('weak spots', () => {
  it('lists what has to be shot, and what is still covered', () => {
    const mother = new Broodmother();
    mother.teleport(new Vector3(0, 500, 0));
    const spots = weakSpotsToRef(mother, []);
    expect(spots.map(({ part }) => part)).not.toContain('hull');
    expect(spots.find(({ part }) => part === 'bay_1')).toMatchObject({ isOpen: true });
    expect(spots.find(({ part }) => part === 'core')).toMatchObject({
      isOpen: false,
      isVital: true,
    });
    expect(spots.find(({ part }) => part === 'bay_2')?.position.y).toBeCloseTo(500);
  });

  it('leaves small ships alone: they are shot as a whole', () => {
    expect(weakSpotsToRef(new Interceptor(), [])).toEqual([]);
  });
});
