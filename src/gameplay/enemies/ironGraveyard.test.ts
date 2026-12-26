import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { STEP_SECONDS } from '@/core/FixedLoop';

import { BlackBox } from '../BlackBox';
import { PulsarBeam } from '../hazards/PulsarBeam';
import { HeatTrace, ReactorWreck, SwarmLeech } from '../HeatTrace';
import { PlayerShip } from '../PlayerShip';
import { World } from '../World';
import { Revenant, ScrapHeap } from './Revenant';

const command = createPilotCommand();

function run(world: World, seconds: number): void {
  for (let t = 0; t < seconds; t += STEP_SECONDS) world.step(command);
}

function shipAt(world: World, position: Vector3): PlayerShip {
  const player = world.spawnPlayer(new PlayerShip());
  player.teleport(position);
  player.flight.throttle = 0;
  return player;
}

/** A star far away along +Z. */
function withStar(seed: string): World {
  const world = new World(seed);
  world.bodies.push({ id: 'star', position: new Vector3(0, 0, 40_000), radius: 500 });
  return world;
}

describe('pulsar beam', () => {
  it('passes in a steady rhythm and burns whoever is in the open', () => {
    const world = withStar('beam');
    const player = shipAt(world, Vector3.Zero());
    const beam = new PulsarBeam(world, { first: 10, period: 20 });
    world.hazards.push(beam);
    expect(beam.secondsUntil(player.position, 0)).toBeCloseTo(10 - 135 / 640, 1);
    run(world, 9);
    expect(beam.hits).toBe(0);
    run(world, 2);
    expect(beam.hits).toBe(1);
    run(world, 19);
    expect(beam.hits).toBe(2);
    // Painful, but one pass alone breaks nothing.
    expect(player.parts.countBroken([...player.parts.ids()])).toBe(0);
  });

  it('spares a ship behind metal, and finds that place', () => {
    const world = withStar('cover');
    const player = shipAt(world, new Vector3(0, 0, -300));
    world.obstacles.add({
      id: world.takeId(),
      position: Vector3.Zero(),
      rotation: Quaternion.Identity(),
      radius: 80,
      shapes: null,
      surface: 'metal',
      variant: 0,
      toughness: Infinity,
    });
    const beam = new PulsarBeam(world, { first: 5, period: 20 });
    world.hazards.push(beam);
    run(world, 8);
    expect(beam.isPlayerCovered).toBe(true);
    expect(beam.hits).toBe(0);
    const cover = beam.findCover(world, new Vector3(260, 0, -200), player);
    if (!cover) throw new Error('No cover found');
    expect(beam.isCovered(world, cover)).toBe(true);
    // The marks show how much room there is: about as much as the wreck is wide.
    const room = beam.widthOfCover(world, new Vector3(0, 0, -300), player);
    expect(room).toBeGreaterThan(45);
    expect(room).toBeLessThanOrEqual(80);
  });
});

describe('black box', () => {
  it('makes the ship heavy while it is towed, and lets go in a roll', () => {
    const world = new World('tow');
    const player = shipAt(world, Vector3.Zero());
    const { maxSpeed } = player.flight.stats;
    const box = world.spawn(new BlackBox(new Vector3(0, 0, -20)));
    run(world, 0.1);
    expect(box.isTowedBy(player)).toBe(false);
    box.isHeld = false;
    run(world, 0.1);
    expect(box.isTowedBy(player)).toBe(true);
    expect(player.flight.stats.boostSpeed).toBeLessThan(maxSpeed);
    world.step({ ...command, dodge: true });
    run(world, 0.1);
    expect(box.isTowedBy(player)).toBe(false);
    expect(player.flight.stats.maxSpeed).toBe(maxSpeed);
  });
});

describe('leech swarm', () => {
  it('sleeps while the ship is cold, hunts a hot one, and prefers a fire', () => {
    const world = new World('swarm');
    const player = shipAt(world, Vector3.Zero());
    const trace = new HeatTrace();
    world.hazards.push(trace);
    const leech = world.spawn(new SwarmLeech(new Vector3(0, 0, 420), 1).settle());
    run(world, 2);
    expect(trace.isCold).toBe(true);
    expect(leech.isHunting).toBe(false);
    player.flight.throttle = 1;
    run(world, 1);
    expect(leech.isHunting).toBe(true);
    const reactor = world.spawn(new ReactorWreck(new Vector3(500, 0, 300)));
    const up = Vector3.Up();
    world.damageEntity(reactor, 'hull', 5, 'plasma', reactor.position, up, up, player.id);
    run(world, 0.5);
    expect(reactor.isBurning).toBe(true);
    expect(leech.isHunting).toBe(false);
  });
});

describe('Revenant', () => {
  function duel(): { world: World; ace: Revenant; heap: ScrapHeap } {
    const world = new World('duel');
    shipAt(world, new Vector3(0, 0, -4000));
    const heap = world.spawn(new ScrapHeap(new Vector3(200, 0, 0), 1));
    const ace = new Revenant();
    ace.heaps.push(heap);
    world.spawn(ace);
    run(world, 0.2);
    return { world, ace, heap };
  }
  const hurt = (world: World, ace: Revenant, part: string): void => {
    const up = Vector3.Up();
    world.damageEntity(ace, part, 1e4, 'plasma', ace.position, up, up, 0);
  };

  it('patches a lost part at a wreck, unless the wreck is gone first', () => {
    const { world, ace } = duel();
    hurt(world, ace, 'engine');
    run(world, 25);
    expect(ace.mended).toBe(1);
    expect(ace.works('engine')).toBe(true);

    const second = duel();
    hurt(second.world, second.ace, 'engine');
    run(second.world, 3.5);
    second.world.destroy(second.heap);
    run(second.world, 1);
    expect(second.ace.denied).toBe(1);
    expect(second.ace.mood).toBe('reel');
  });

  it('gets up twice and stays down the third time', () => {
    const { world, ace } = duel();
    for (let death = 1; death <= 2; death++) {
      for (const id of ['wing_l', 'wing_r', 'engine', 'claw', 'hull']) hurt(world, ace, id);
      expect(ace.deaths).toBe(death);
      expect(ace.isGone).toBe(true);
      run(world, 6);
      expect(ace.isAlive).toBe(true);
      expect(ace.phase).toBe(death + 1);
      expect(ace.parts.conditionOf('hull')).toBeGreaterThan(0.9);
    }
    for (const id of ['wing_l', 'wing_r', 'engine', 'claw', 'hull']) hurt(world, ace, id);
    expect(ace.isAlive).toBe(false);
  });
});
