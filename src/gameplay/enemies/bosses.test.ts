import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { PartState } from '@/contracts/parts';

import { SolarStorm } from '../hazards/SolarStorm';
import { PlayerShip } from '../PlayerShip';
import { World } from '../World';
import { ForgeCore, ForgeTitan, PLATES } from './ForgeTitan';
import { JOINTS, Leviathan } from './Leviathan';
import { LeviathanSegment, LINK_PITCH } from './LeviathanSegment';

function arena(): { world: World; player: PlayerShip } {
  const world = new World('arena');
  const player = world.spawnPlayer(new PlayerShip());
  player.place(Vector3.Zero(), Quaternion.Identity());
  return { world, player };
}

function addBlock(world: World, position: Vector3, radius: number): number {
  const id = world.takeId();
  world.obstacles.add({
    id,
    position,
    rotation: Quaternion.Identity(),
    radius,
    shapes: null,
    surface: 'ice',
    variant: 0,
    toughness: Infinity,
  });
  return id;
}

/** Steps the world while the player stays where it is, until `isDone` or the time is up. */
function runUntil(world: World, seconds: number, isDone: () => boolean = () => false): boolean {
  const command = { ...createPilotCommand(), throttle: -1 };
  const end = world.time + seconds;
  while (world.time < end) {
    if (isDone()) return true;
    world.step(command);
  }
  return isDone();
}

const hitPart = (world: World, target: LeviathanSegment | ForgeTitan, part: string): void => {
  const up = Vector3.Up();
  world.damageEntity(target, part, 1e5, 'plasma', target.position, up, up, world.player?.id ?? 0);
};

describe('Leviathan', () => {
  it('drags its body along the path of its head', () => {
    const { world } = arena();
    const serpent = new Leviathan();
    serpent.teleport(new Vector3(0, 0, 600));
    world.spawn(serpent);
    runUntil(world, 20, () => {
      const alive = serpent.links.filter((link) => link.isAlive);
      for (const [i, link] of alive.entries()) {
        const before = alive[i - 1];
        if (!before) continue;
        const gap = Vector3.Distance(before.position, link.position);
        expect(gap).toBeLessThan(LINK_PITCH + 45);
      }
      return false;
    });
    expect(world.entities.filter((entity) => entity instanceof LeviathanSegment)).toHaveLength(14);
  });

  it('loses two links with every joint and opens its core at the end', () => {
    const { world, player } = arena();
    player.isUntouchable = true;
    const serpent = new Leviathan();
    serpent.teleport(new Vector3(0, 0, 900));
    world.spawn(serpent);
    runUntil(world, 0.1);
    JOINTS.forEach((joint, index) => {
      const link = serpent.links.find((entry) => entry.joint === joint);
      if (!link) throw new Error(`No link carries ${joint}`);
      hitPart(world, link, 'joint');
      expect(serpent.parts.stateOf(joint)).toBe(PartState.Broken);
      expect(serpent.links.filter(({ isAlive }) => isAlive)).toHaveLength(14 - 2 * (index + 1));
    });
    runUntil(world, 0.1);
    expect(serpent.phase).toBe(3);
    expect(serpent.parts.armourOf('core')).toBeLessThan(0.9);
  });

  it('knocks itself out on a large block of ice', () => {
    const { world, player } = arena();
    // A ring of ice close around the player: every charge has to end in it.
    const blocks: number[] = [];
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const place = new Vector3(Math.sin(angle) * 260, 0, Math.cos(angle) * 260);
      blocks.push(addBlock(world, place, 65));
    }
    const serpent = new Leviathan();
    serpent.teleport(new Vector3(0, 0, 700));
    world.spawn(serpent);
    expect(runUntil(world, 30, () => serpent.crashes > 0)).toBe(true);
    runUntil(world, 0.1);
    expect(serpent.stunned).toBeGreaterThan(3);
    expect(serpent.isOpen).toBe(true);
    expect(serpent.parts.armourOf('joint_1')).toBe(0);
    expect(blocks.filter((id) => world.obstacles.all.has(id))).toHaveLength(blocks.length - 1);
    expect(player.isAlive).toBe(true);
  });
});

describe('Forge Titan', () => {
  it('is hard all over, until a storm finds it in the open', () => {
    const { world, player } = arena();
    player.isUntouchable = true;
    world.bodies.push({ id: 'star', position: new Vector3(0, 0, 50_000), radius: 5000 });
    const titan = new ForgeTitan();
    titan.home.set(0, 0, 800);
    titan.teleport(titan.home);
    world.spawn(titan);
    runUntil(world, 0.1);
    for (const plate of PLATES) expect(titan.parts.armourOf(plate)).toBeGreaterThan(0.5);
    world.hazards.push(new SolarStorm(world, { first: 0, calm: 20, warning: 2, burn: 6 }));
    expect(runUntil(world, 5, () => titan.isSoft)).toBe(true);
    for (const plate of PLATES) expect(titan.parts.armourOf(plate)).toBeLessThan(0.2);
  });

  it('softens and mends the plate it heats', () => {
    const { world, player } = arena();
    player.isUntouchable = true;
    const titan = new ForgeTitan();
    titan.home.set(0, 0, 900);
    titan.teleport(titan.home);
    world.spawn(titan);
    runUntil(world, 0.1);
    titan.parts.damage('plate_2', 600);
    const wounded = titan.parts.conditionOf('plate_2');
    expect(wounded).toBeLessThan(0.9);
    expect(runUntil(world, 30, () => titan.heated === 'plate_2')).toBe(true);
    runUntil(world, 0.1);
    expect(titan.parts.armourOf('plate_2')).toBe(0);
    runUntil(world, 8);
    expect(titan.heated).toBeNull();
    expect(titan.parts.conditionOf('plate_2')).toBeGreaterThan(wounded);
  });

  it('is burnt by a core that is shot down next to it', () => {
    const { world, player } = arena();
    player.isUntouchable = true;
    const titan = new ForgeTitan();
    titan.home.set(0, 0, 700);
    titan.teleport(titan.home);
    world.spawn(titan);
    const findCore = (): ForgeCore | undefined =>
      world.entities.find((entity) => entity instanceof ForgeCore);
    expect(runUntil(world, 20, () => findCore() !== undefined)).toBe(true);
    const core = findCore();
    if (core) world.destroy(core);
    expect(PLATES.some((plate) => titan.parts.conditionOf(plate) < 1)).toBe(true);
    expect(world.telegraphs.active.some(({ ownerId }) => ownerId === core?.id)).toBe(false);
  });
});
