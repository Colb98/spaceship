import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { PartState } from '@/contracts/parts';
import { STEP_SECONDS } from '@/core/FixedLoop';

import { SporeField } from '../hazards/SporeField';
import { Infection } from '../InfectedStation';
import type { InfectionPlan } from '../InfectedStation';
import { PlayerShip } from '../PlayerShip';
import { Station } from '../Station';
import { World } from '../World';
import { Mycelion, NODES } from './Mycelion';
import { SporeNest } from './SporeNest';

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

describe('spores', () => {
  it('eat the canopy first, then the next part, and spare the hull', () => {
    const world = new World('spores');
    const player = shipAt(world, Vector3.Zero());
    SporeField.of(world).add({ position: Vector3.Zero(), radius: 200 });
    run(world, 6);
    expect(player.parts.stateOf('canopy')).toBeGreaterThanOrEqual(PartState.Scratched);
    expect(player.parts.stateOf('weapons')).toBe(PartState.Intact);
    run(world, 9);
    expect(player.parts.stateOf('canopy')).toBe(PartState.Critical);
    expect(player.parts.stateOf('weapons')).toBeGreaterThanOrEqual(PartState.Scratched);
    expect(player.parts.stateOf('hull')).toBe(PartState.Intact);
  });

  it('are blown away by explosions', () => {
    const world = new World('blow');
    const field = SporeField.of(world);
    const cloud = field.add({ position: Vector3.Zero(), radius: 100 });
    for (let i = 0; i < 4; i++) {
      world.events.emit('blast', {
        position: new Vector3(60, 0, 0),
        radius: 90,
        damage: 'explosive',
      });
    }
    expect(cloud.density).toBeLessThan(0.3);
  });
});

describe('Spore nest', () => {
  it('opens when one mine sets off the ring, and shuts again', () => {
    const world = new World('nest');
    const player = shipAt(world, new Vector3(0, 0, -1500));
    const nest = world.spawn(new SporeNest(world, Vector3.Zero()));
    nest.populate(world);
    run(world, 0.5);
    expect(nest.isOpen).toBe(false);
    expect(nest.parts.armourOf('heart')).toBeGreaterThan(0.9);
    const [mine] = nest.mines;
    if (!mine) throw new Error('The ring is empty');
    world.destroy(mine);
    run(world, 2.5);
    expect(nest.ring).toBeLessThan(0.4);
    expect(nest.isOpen).toBe(true);
    // The chain is no danger for whoever set it off.
    expect(player.parts.conditionOf('hull')).toBe(1);
    run(world, 14);
    expect(nest.isOpen).toBe(false);
  });
});

describe('Infection', () => {
  const plan: InfectionPlan = { ripening: 20, most: 6 };

  it('bursts when nobody comes, and dies without a trace under serum', () => {
    const world = new World('plague');
    const player = shipAt(world, new Vector3(0, 0, 2000));
    const station = world.spawn(new Station('repair', Vector3.Zero(), player.rotation.clone()));
    const plague = new Infection(world, station, plan);
    world.hazards.push(plague);
    const first = plague.seed(world);
    const second = plague.seed(world);
    if (!first || !second) throw new Error('No place to take root');
    run(world, 1);
    player.teleport(first.position.add(new Vector3(0, 40, 0)));
    run(world, 0.2);
    expect(first.isCured).toBe(true);
    player.teleport(new Vector3(0, 0, 2000));
    run(world, 20);
    expect(second.isAlive).toBe(false);
    expect(station.parts.conditionOf('hull')).toBeLessThan(1);
  });
});

describe('Mycelion', () => {
  it('gapes only once every waking node is down, and its nodes grow back', () => {
    const world = new World('giant');
    shipAt(world, new Vector3(0, 0, -5000));
    const giant = world.spawn(new Mycelion(world, Vector3.Zero()));
    run(world, 0.2);
    expect(giant.phase).toBe(1);
    const kill = (index: number): void => {
      const at = giant.tentacles[index]?.root ?? Vector3.Zero();
      const up = Vector3.Up();
      const id = `node_${String(index + 1)}`;
      world.damageEntity(giant, id, 1e4, 'plasma', at, up, up, 0);
    };
    kill(0);
    kill(1);
    kill(2);
    run(world, 3);
    expect(giant.isGaping).toBe(false);
    run(world, 60);
    expect(giant.nodesLeft).toBe(4);
    for (let i = 0; i < NODES; i++) kill(i);
    run(world, 5);
    expect(giant.isGaping).toBe(true);
    expect(giant.parts.armourOf('heart')).toBe(0);
  });

  it('throws a ship up again that it has swallowed', () => {
    const world = new World('swallow', 'easy');
    const player = shipAt(world, new Vector3(0, 0, -5000));
    const giant = world.spawn(new Mycelion(world, Vector3.Zero()));
    run(world, 0.2);
    player.teleport(giant.throat);
    run(world, 2);
    expect(giant.stomach.isPlayerInside).toBe(true);
    // It has to be out again within half a minute, whatever the pilot does.
    let seconds = 0;
    while (giant.stomach.isPlayerInside && seconds < 30) {
      run(world, 0.5);
      seconds += 0.5;
    }
    expect(seconds).toBeLessThan(30);
    expect(player.isAlive).toBe(true);
    run(world, 0.5);
    expect(player.position.z).toBeLessThan(-240);
  });
});
