import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';

import { Interceptor } from './enemies/Interceptor';
import { Jammer, JammerImage } from './enemies/Jammer';
import { Phantom } from './enemies/Phantom';
import { PlayerShip } from './PlayerShip';
import { FOG_RANGE, isHidden, Visibility } from './Visibility';
import { World } from './World';

function foggyWorld(): { world: World; player: PlayerShip; fog: Visibility } {
  const world = new World('fog');
  const player = world.spawnPlayer(new PlayerShip());
  player.place(Vector3.Zero(), Quaternion.Identity());
  const fog = new Visibility(world);
  world.visibility = fog;
  return { world, player, fog };
}

/** An interceptor that is knocked out, so that it stays where it is. */
function park(world: World, at: Vector3): Interceptor {
  const ship = new Interceptor();
  ship.teleport(at);
  ship.stunned = 1000;
  return world.spawn(ship);
}

function run(world: World, seconds: number, change: Partial<PilotCommand> = {}): void {
  const command = { ...createPilotCommand(), throttle: -1, ...change };
  for (let i = 0; i < seconds * 60; i++) world.step(command);
}

describe('visibility', () => {
  it('hides what is far away until a pulse passes it', () => {
    const { world, fog } = foggyWorld();
    const near = park(world, new Vector3(0, 0, FOG_RANGE - 150));
    const far = park(world, new Vector3(0, 0, FOG_RANGE + 700));
    run(world, 0.2);
    expect(isHidden(world, near)).toBe(false);
    expect(isHidden(world, far)).toBe(true);
    world.step({ ...createPilotCommand(), nextTarget: true });
    expect(fog.pulseReadiness).toBeLessThan(0.1);
    run(world, 0.5);
    expect(isHidden(world, far)).toBe(true);
    run(world, 1);
    expect(isHidden(world, far)).toBe(false);
    run(world, 7);
    expect(isHidden(world, far)).toBe(true);
  });

  it('never leaves the missile lock on something hidden', () => {
    const { world, player } = foggyWorld();
    const far = park(world, new Vector3(0, 0, 1500));
    run(world, 1);
    expect(player.targetId).toBe(0);
    const near = park(world, new Vector3(100, 0, 500));
    run(world, 0.2);
    expect(player.targetId).toBe(near.id);
    expect(far.isAlive).toBe(true);
  });

  it('lets a quiet ship vanish inside a bank', () => {
    const { world, player, fog } = foggyWorld();
    fog.banks.push({ position: Vector3.Zero(), radius: 300 });
    const hunter = new Vector3(0, 0, 700);
    run(world, 0.2);
    expect(fog.isConcealed).toBe(true);
    expect(fog.playerSeenFrom(hunter, player)).not.toBe(player);
    expect(fog.playerSeenFrom(new Vector3(0, 0, 100), player)).toBe(player);
    run(world, 0.1, { firePrimary: true });
    expect(fog.isConcealed).toBe(false);
    expect(fog.playerSeenFrom(hunter, player)).toBe(player);
  });

  it('tears the cloak of a phantom with a pulse', () => {
    const { world } = foggyWorld();
    const phantom = new Phantom();
    phantom.teleport(new Vector3(0, 0, 700));
    world.spawn(phantom);
    run(world, 0.1);
    expect(isHidden(world, phantom)).toBe(true);
    world.step({ ...createPilotCommand(), nextTarget: true });
    run(world, 1);
    expect(isHidden(world, phantom)).toBe(false);
  });

  it('goes blind near a jammer until its dishes are gone', () => {
    const { world, fog } = foggyWorld();
    const jammer = world.spawn(new Jammer(new Vector3(0, 0, 900)));
    const other = park(world, new Vector3(500, 0, 0));
    run(world, 0.1);
    expect(isHidden(world, other)).toBe(true);
    world.destroy(jammer);
    run(world, 0.1);
    expect(fog.jammers).toHaveLength(0);
    expect(isHidden(world, other)).toBe(false);
  });

  it('unmasks a false jammer with a pulse', () => {
    const { world } = foggyWorld();
    const image = world.spawn(new JammerImage(new Vector3(0, 0, 1500)));
    let byPulse: boolean | null = null;
    image.onUnmasked = (value) => {
      byPulse = value;
    };
    run(world, 0.5);
    expect(image.isAlive).toBe(true);
    world.step({ ...createPilotCommand(), nextTarget: true });
    run(world, 1.5);
    expect(image.isAlive).toBe(false);
    expect(byPulse).toBe(true);
  });
});
