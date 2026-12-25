import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { PartState } from '@/contracts/parts';

import { AdriftShip } from './AdriftShip';
import { CLAMP_IDS, CrownAnchor, STRAIN_SECONDS } from './enemies/CrownAnchor';
import { Eclipse, GENERATOR_IDS } from './enemies/Eclipse';
import type { Entity } from './Entity';
import { GravityField } from './hazards/GravityField';
import { PlayerShip } from './PlayerShip';
import { World } from './World';

const idle = createPilotCommand();

function space(seed: string, at = new Vector3(0, 0, -900)): { world: World; ship: PlayerShip } {
  const world = new World(seed);
  const ship = world.spawnPlayer(new PlayerShip());
  ship.position.copyFrom(at);
  return { world, ship };
}

function run(world: World, seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds * 60; i++) {
    each?.();
    world.step(idle);
  }
}

function hit(world: World, target: Entity, part: string, damage: number): void {
  const up = Vector3.Up();
  world.damageEntity(target, part, damage, 'kinetic', target.position, up, up.scale(-1), 1);
}

describe('ship adrift', () => {
  const PLAN = { core: 100, reach: 1500, strength: 60, slowest: 0.12 };

  it('falls slower the deeper it is', () => {
    const { world, ship } = space('fall', new Vector3(0, 0, -4000));
    const field = GravityField.of(world);
    const well = field.open({ position: Vector3.Zero(), ...PLAN });
    const [high, low] = [900, 260].map((x) => {
      const freighter = new AdriftShip(world, well, 1200);
      freighter.teleport(new Vector3(x, 0, 0));
      return world.spawn(freighter);
    });
    if (!high || !low) throw new Error('no ships');
    const [from, fromLow] = [high.height, low.height];
    run(world, 12);
    expect(ship.isAlive).toBe(true);
    expect(from - high.height).toBeGreaterThan((fromLow - low.height) * 2);
  });

  it('is made fast by a ship that stays close, and slows it down until it is safe', () => {
    const { world, ship } = space('tow', new Vector3(700, 0, 90));
    const field = GravityField.of(world);
    const well = field.open({ position: Vector3.Zero(), ...PLAN });
    const freighter = new AdriftShip(world, well, 1000);
    freighter.teleport(new Vector3(700, 0, 0));
    world.spawn(freighter);
    const speed = ship.flight.stats.maxSpeed;
    run(world, 5, () => {
      freighter.position.addToRef(new Vector3(0, 0, 90), ship.position);
    });
    expect(freighter.state).toBe('towed');
    expect(field.paceOf(freighter)).toBe(1);
    expect(ship.flight.stats.maxSpeed).toBeLessThan(speed * 0.6);
    // Straight out, at a pace that the line can follow.
    run(world, 12, () => {
      ship.position.x += 60 / 60;
      ship.position.z = 90;
    });
    expect(freighter.state).toBe('safe');
    expect(ship.flight.stats.maxSpeed).toBeCloseTo(speed, 5);
  });

  it('is lost when its burning tank goes off, which takes longer in slow time', () => {
    const fuse = (x: number): number => {
      const { world } = space('fuse', new Vector3(0, 0, -4000));
      const well = GravityField.of(world).open({ position: Vector3.Zero(), ...PLAN });
      const freighter = new AdriftShip(world, well, 1200);
      freighter.teleport(new Vector3(x, 0, 0));
      world.spawn(freighter);
      freighter.ignite(world, 4);
      while (freighter.isAlive && world.time < 90) world.step(idle);
      return world.time;
    };
    expect(fuse(900)).toBeLessThan(12);
    expect(fuse(250)).toBeGreaterThan(fuse(900) * 1.5);
  });

  it('is out of danger once the tank is shot off', () => {
    const { world } = space('tank', new Vector3(0, 0, -4000));
    const well = GravityField.of(world).open({ position: Vector3.Zero(), ...PLAN });
    const freighter = new AdriftShip(world, well, 1200);
    freighter.teleport(new Vector3(900, 0, 0));
    world.spawn(freighter);
    const tank = freighter.ignite(world, 6);
    world.step(idle);
    hit(world, tank, 'hull', 9999);
    run(world, 12);
    expect(freighter.isAlive).toBe(true);
    expect(freighter.fuse).toBeNull();
  });
});

describe('crown anchor', () => {
  function anchor(world: World): CrownAnchor {
    return new CrownAnchor({ toughness: 300 }).settle(world, Vector3.Zero());
  }

  it('shrugs off shots until somebody steals speed from its well', () => {
    const { world } = space('anchor');
    const crown = anchor(world);
    run(world, 0.1);
    hit(world, crown, 'clamp_1', 300);
    const shut = crown.parts.conditionOf('clamp_1');
    expect(shut).toBeGreaterThan(0.8);
    if (crown.well) crown.well.passes++;
    run(world, 0.1);
    expect(crown.isStrained).toBe(true);
    hit(world, crown, 'clamp_1', 150);
    expect(crown.parts.conditionOf('clamp_1')).toBeLessThan(shut - 0.4);
    run(world, STRAIN_SECONDS + 0.5);
    expect(crown.isStrained).toBe(false);
  });

  it('caves in with a warning once the last clamp is gone, and takes its well along', () => {
    const { world } = space('collapse');
    const crown = anchor(world);
    if (crown.well) crown.well.passes++;
    run(world, 0.1);
    let warned = 0;
    world.events.on('telegraphStarted', ({ telegraph }) => {
      warned = telegraph.landsAt - telegraph.startsAt;
    });
    for (const id of CLAMP_IDS) hit(world, crown, id, 9999);
    expect(crown.isCollapsing).toBe(true);
    expect(warned).toBeGreaterThanOrEqual(0.8);
    run(world, 8);
    expect(crown.isAlive).toBe(false);
    expect(GravityField.of(world).wells).toHaveLength(0);
  });
});

describe('Eclipse', () => {
  function eclipse(seed: string): { world: World; ship: PlayerShip; boss: Eclipse } {
    const { world, ship } = space(seed);
    ship.isUntouchable = true;
    GravityField.of(world);
    const boss = world.spawn(new Eclipse().settle(Vector3.Zero(), ship.position));
    return { world, ship, boss };
  }
  const breakGenerators = (world: World, boss: Eclipse, ids: readonly string[]): void => {
    for (const id of ids) {
      // As they lie during the totality.
      boss.parts.setArmour(id, 0);
      hit(world, boss, id, 9999);
    }
  };

  it('opens her shell segment by segment, and her heart only after the last', () => {
    const { world, boss } = eclipse('segments');
    const shell = (): number => boss.shapes.filter(({ part }) => part === 'door').length;
    const whole = shell();
    breakGenerators(world, boss, GENERATOR_IDS.slice(0, 1));
    expect(boss.isSegmentGone(0)).toBe(true);
    expect(shell()).toBeLessThan(whole);
    hit(world, boss, 'core', 400);
    const fed = boss.parts.conditionOf('core');
    expect(fed).toBeGreaterThan(0.98);
    breakGenerators(world, boss, GENERATOR_IDS.slice(1));
    expect(shell()).toBe(0);
    hit(world, boss, 'core', 400);
    expect(boss.parts.conditionOf('core')).toBeLessThan(fed - 0.05);
  });

  it('goes through three phases with the generators, never skipping one', () => {
    const { world, boss } = eclipse('phases');
    const phases: number[] = [];
    world.events.on('phaseChanged', ({ phase }) => phases.push(phase));
    run(world, 0.5);
    breakGenerators(world, boss, GENERATOR_IDS.slice(0, 3));
    run(world, 0.5);
    breakGenerators(world, boss, GENERATOR_IDS.slice(3));
    run(world, 0.5);
    expect(phases).toEqual([1, 2, 3]);
  });

  it('lays the generators bare while the main gun drinks her light, and rocks do not stop it', () => {
    const { world, ship, boss } = eclipse('totality');
    world.obstacles.add({
      id: 900,
      position: ship.position.scale(0.5),
      rotation: boss.rotation.clone(),
      radius: 90,
      shapes: null,
      surface: 'rock',
      variant: 0,
      toughness: 5000,
    });
    let bare = 0;
    let shots = 0;
    world.events.on('beamFired', ({ ownerId, damage }) => {
      if (ownerId === boss.id && damage === 'plasma') shots++;
    });
    run(world, 45, () => {
      ship.position.set(0, 0, -900);
      if (boss.isBare) bare++;
    });
    expect(shots).toBeGreaterThanOrEqual(4);
    expect(bare / 60).toBeGreaterThan(5);
    expect(world.obstacles.all.has(900)).toBe(false);
  });

  it('remembers three of the nine old bosses in every phase, all of them with warnings', () => {
    const { world, ship, boss } = eclipse('memories');
    const seen = new Set<string>();
    let shortest = Infinity;
    world.events.on('telegraphStarted', ({ telegraph }) => {
      shortest = Math.min(shortest, telegraph.landsAt - telegraph.startsAt);
    });
    const watch = (): void => {
      ship.position.set(0, 0, -900);
      if (boss.remembered) seen.add(boss.remembered);
    };
    for (const gone of [[], GENERATOR_IDS.slice(0, 3), GENERATOR_IDS.slice(3)]) {
      breakGenerators(world, boss, gone);
      run(world, 110, watch);
    }
    expect(boss.isAlive).toBe(true);
    expect(seen.size).toBe(9);
    expect(shortest).toBeGreaterThanOrEqual(0.8);
  });

  it('leaves no well, portal or part of a broken generator behind', () => {
    const { world, boss } = eclipse('end');
    run(world, 40);
    breakGenerators(world, boss, GENERATOR_IDS);
    hit(world, boss, 'core', 1e6);
    run(world, 4);
    expect(boss.isAlive).toBe(false);
    expect(GravityField.of(world).wells).toHaveLength(0);
    expect(world.portals.active).toHaveLength(0);
    expect(boss.parts.stateOf('generator_1')).toBe(PartState.Broken);
  });
});
