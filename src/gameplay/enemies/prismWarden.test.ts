import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';

import { PlayerShip } from '../PlayerShip';
import { World } from '../World';
import { Mirage, PrismWarden, WardenMirror } from './PrismWarden';

function createArena(seed: string): { world: World; player: PlayerShip; warden: PrismWarden } {
  const world = new World(seed);
  const player = world.spawnPlayer(new PlayerShip());
  player.place(new Vector3(0, 0, -900), Quaternion.Identity());
  const warden = world.spawn(new PrismWarden());
  return { world, player, warden };
}

function waitFor(world: World, isDone: () => boolean, limit = 60): void {
  const until = world.time + limit;
  // The guns stay silent, and the ship keeps still and whole.
  const { player } = world;
  if (player) player.parts.damageScale = 0;
  while (!isDone()) {
    if (world.time > until) throw new Error('It never happened');
    world.step({ ...createPilotCommand(), throttle: -1 });
  }
}

function hurt(world: World, target: PrismWarden | Mirage | WardenMirror, amount: number): void {
  const away = Vector3.Forward();
  const { position } = target;
  const id = world.player?.id ?? 0;
  const part = target instanceof WardenMirror ? 'hull' : 'core';
  world.damageEntity(target, part, amount, 'plasma', position, away, away.scale(-1), id);
}

describe('Prism Warden', () => {
  it('gets its own beam back when the mirror under it breaks', () => {
    const { world, warden } = createArena('backlash');
    const lit = (): WardenMirror | undefined =>
      world.entities.find(
        (entity): entity is WardenMirror => entity instanceof WardenMirror && entity.lit > 0,
      );
    waitFor(world, () => lit() !== undefined);
    const mirror = lit();
    if (!mirror) throw new Error('No mirror is lit');
    const announced = world.telegraphs.active.filter(({ ownerId }) => ownerId === mirror.id);
    expect(announced.length).toBeGreaterThanOrEqual(2);
    const heart = warden.parts.conditionOf('core');
    expect(warden.isOpen).toBe(false);
    hurt(world, mirror, 400);
    expect(mirror.isAlive).toBe(false);
    expect(world.telegraphs.active.some(({ ownerId }) => ownerId === mirror.id)).toBe(false);
    expect(warden.isOpen).toBe(true);
    expect(warden.parts.conditionOf('core')).toBeLessThan(heart);
  });

  it('opens when it has lost all mirrors, and closes behind a new set', () => {
    const { world, warden } = createArena('blind');
    const mirrors = (): WardenMirror[] =>
      world.entities.filter((entity) => entity instanceof WardenMirror);
    waitFor(world, () => mirrors().length === 4);
    for (const mirror of mirrors()) hurt(world, mirror, 400);
    expect(warden.isOpen).toBe(true);
    waitFor(world, () => !warden.isOpen);
    waitFor(world, () => mirrors().length === 4, 20);
  });

  it('can be told from its images: shadow, spin and red lines', () => {
    const { world, warden } = createArena('split');
    waitFor(world, () => warden.phase === 1);
    warden.parts.setArmour('core', 0);
    while (warden.parts.conditionOf('core') > 0.6) hurt(world, warden, 100);
    waitFor(world, () => world.entities.some((entity) => entity instanceof Mirage));
    const images = world.entities.filter((entity) => entity instanceof Mirage);
    expect(images).toHaveLength(3);
    expect(warden.castsShadow).toBe(true);
    const before = [warden, ...images].map(({ rotation }) => rotation.toEulerAngles().y);
    waitFor(world, () => world.telegraphs.active.length > 0);
    const turned = [warden, ...images].map(({ rotation }, i) =>
      Math.sin(rotation.toEulerAngles().y - (before[i] ?? 0)),
    );
    expect(turned[0]).toBeGreaterThan(0);
    for (const [index, image] of images.entries()) {
      expect(image.castsShadow).toBe(false);
      expect(turned[index + 1]).toBeLessThan(0);
      expect(world.telegraphs.active.some(({ ownerId }) => ownerId === image.id)).toBe(false);
    }
    expect(world.telegraphs.active.some(({ ownerId }) => ownerId === warden.id)).toBe(true);
    // The wrong one bursts, behind a warning of its own.
    const [first] = images;
    if (!first) return;
    hurt(world, first, 60);
    expect(first.isAlive).toBe(false);
    expect(world.telegraphs.active.some(({ shape }) => shape.kind === 'sphere')).toBe(true);
    // In the end all images are gone, and it is itself again.
    waitFor(world, () => !warden.isSplit);
    expect(world.entities.some((entity) => entity instanceof Mirage)).toBe(false);
    expect(warden.isUntouchable).toBe(false);
  });
});
