import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';

import { Smelter, COOLERS } from './enemies/Smelter';
import { Freighter } from './Freighter';
import { FireWave } from './hazards/FireWave';
import { SolarStorm } from './hazards/SolarStorm';
import { PlayerShip } from './PlayerShip';
import { directionToSun, isShaded, nearestShelter } from './shade';
import { World } from './World';

const PLAN = { first: 1, calm: 20, warning: 6, burn: 5 };

/** The sun stands far out on +Z, a large rock 300 m in front of the origin. */
function sunnyWorld(): { world: World; player: PlayerShip } {
  const world = new World('sun');
  world.bodies.push({ id: 'star', position: new Vector3(0, 0, 50_000), radius: 5000 });
  addRock(world, new Vector3(0, 0, 300), 150);
  const player = world.spawnPlayer(new PlayerShip());
  player.place(Vector3.Zero(), Quaternion.Identity());
  return { world, player };
}

function addRock(world: World, position: Vector3, radius: number): void {
  world.obstacles.add({
    id: world.takeId(),
    position,
    rotation: Quaternion.Identity(),
    radius,
    shapes: null,
    surface: 'rock',
    variant: 0,
    toughness: Infinity,
  });
}

function run(world: World, seconds: number): void {
  const command = { ...createPilotCommand(), throttle: -1 };
  for (let i = 0; i < seconds * 60; i++) world.step(command);
}

describe('shadows', () => {
  it('lie behind large rocks only, and end somewhere', () => {
    const { world } = sunnyWorld();
    const sun = directionToSun(world);
    addRock(world, new Vector3(1000, 0, 300), 20);
    expect(isShaded(world, Vector3.Zero(), sun)).toBe(true);
    expect(isShaded(world, new Vector3(0, 0, 600), sun)).toBe(false);
    expect(isShaded(world, new Vector3(220, 0, 0), sun)).toBe(false);
    expect(isShaded(world, new Vector3(0, 0, -2600), sun)).toBe(false);
    expect(isShaded(world, new Vector3(1000, 0, 0), sun)).toBe(false);
  });

  it('are found from nearby', () => {
    const { world } = sunnyWorld();
    const sun = directionToSun(world);
    const shelter = nearestShelter(world, new Vector3(700, 0, 0), sun);
    expect(shelter).not.toBeNull();
    if (shelter) expect(isShaded(world, shelter.position, sun)).toBe(true);
  });
});

describe('solar storm', () => {
  it('is announced well ahead and spares whoever hides', () => {
    const { world, player } = sunnyWorld();
    const exposed = new Freighter();
    exposed.teleport(new Vector3(900, 0, 0));
    world.spawn(exposed);
    const storm = new SolarStorm(world, PLAN);
    world.hazards.push(storm);
    let hits = 0;
    let firstHitAt = 0;
    let announcedAt = 0;
    world.events.on('hit', ({ targetId }) => {
      if (targetId === player.id) hits++;
      else firstHitAt ||= world.time;
    });
    for (let i = 0; i < 13 * 60; i++) {
      run(world, 1 / 60);
      if (storm.phase === 'warning') announcedAt ||= world.time;
    }
    expect(hits).toBe(0);
    expect(announcedAt).toBeGreaterThan(0);
    expect(firstHitAt - announcedAt).toBeGreaterThanOrEqual(PLAN.warning - 0.1);
    expect(storm.phase).toBe('calm');
  });

  it('burns a ship in the open, but never kills a healthy one in a single wave', () => {
    const { world, player } = sunnyWorld();
    player.place(new Vector3(800, 0, 0), Quaternion.Identity());
    world.hazards.push(new SolarStorm(world, PLAN));
    let heaviest = 0;
    world.events.on('hit', ({ targetId, severity }) => {
      if (targetId === player.id) heaviest = Math.max(heaviest, severity * 90);
    });
    run(world, 13);
    expect(heaviest).toBeGreaterThan(0);
    expect(heaviest).toBeLessThan(18);
    expect(player.isAlive).toBe(true);
  });

  it('blows up a smelter that has lost its radiators', () => {
    const { world, player } = sunnyWorld();
    const smelter = world.spawn(new Smelter(new Vector3(1500, 0, 0)));
    for (const id of COOLERS) {
      const { position } = smelter;
      const up = Vector3.Up();
      world.damageEntity(smelter, id, 1000, 'plasma', position, up, up, player.id);
    }
    expect(smelter.isOverheating).toBe(true);
    world.hazards.push(new SolarStorm(world, PLAN));
    run(world, 13);
    expect(smelter.isAlive).toBe(false);
    expect(smelter.wasBurntOut).toBe(true);
  });
});

describe('fire wave', () => {
  it('burns what it has passed and nothing ahead of it', () => {
    const { world, player } = sunnyWorld();
    player.place(new Vector3(800, 0, 0), Quaternion.Identity());
    const wave = new FireWave(world, new Vector3(0, 0, 500), 100, 5000);
    world.hazards.push(wave);
    let burnt = 0;
    world.events.on('hit', ({ targetId }) => {
      if (targetId === player.id) burnt++;
    });
    run(world, 4);
    expect(wave.leadOf(player.position)).toBeGreaterThan(0);
    expect(burnt).toBe(0);
    run(world, 2);
    expect(wave.leadOf(player.position)).toBeLessThan(0);
    expect(burnt).toBeGreaterThan(0);
  });
});

describe('freighter', () => {
  it('follows its course to the end, more slowly without an engine', () => {
    const sail = (isBroken: boolean): number => {
      const world = new World('sail');
      const ship = world.spawn(new Freighter({ speed: 60 }));
      if (isBroken) ship.parts.damage('engine_l', 1e4);
      ship.sailTo(new Vector3(0, 0, 500), new Vector3(400, 0, 900));
      while (!ship.hasArrived && world.time < 120) world.step(createPilotCommand());
      expect(Vector3.Distance(ship.position, new Vector3(400, 0, 900))).toBeLessThan(80);
      return world.time;
    };
    expect(sail(true)).toBeGreaterThan(sail(false) * 1.2);
  });
});
