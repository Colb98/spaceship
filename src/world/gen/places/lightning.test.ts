import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import type { Telegraph } from '@/contracts/telegraph';
import { PlayerShip } from '@/gameplay/PlayerShip';
import { World } from '@/gameplay/World';

import { cloudDepth, generateStormClouds, LightningHazard } from './lightning';

const AREA = {
  center: Vector3.Zero(),
  radius: 3000,
  count: 14,
  size: [220, 420],
} as const;

describe('lightning', () => {
  it('spreads the clouds and repeats them for a seed', () => {
    const clouds = generateStormClouds('a', AREA);
    expect(clouds).toEqual(generateStormClouds('a', AREA));
    expect(clouds).toHaveLength(14);
    for (const { position, radius } of clouds) {
      expect(position.length()).toBeLessThan(3300);
      expect(radius).toBeGreaterThanOrEqual(220);
    }
    const [first] = clouds;
    if (!first) throw new Error('No clouds');
    expect(cloudDepth(clouds, 0, first.position)).toBeGreaterThan(0.6);
    expect(cloudDepth(clouds, 0, new Vector3(0, 9000, 0))).toBe(0);
  });

  it('announces every strike and lands where it was announced', () => {
    const world = new World('storm');
    const player = world.spawnPlayer(new PlayerShip());
    player.place(new Vector3(100, 0, 0), Quaternion.Identity());
    const hazard = new LightningHazard(generateStormClouds('a', AREA));
    const warned: Telegraph[] = [];
    const landed: { from: Vector3; at: number }[] = [];
    world.events.on('telegraphStarted', ({ telegraph }) => warned.push(telegraph));
    hazard.onStrike = (from) => landed.push({ from: from.clone(), at: world.time });
    for (let i = 0; i < 60 * 30; i++) {
      world.time += 1 / 60;
      hazard.step(world, 1 / 60);
      world.telegraphs.step(world, 1 / 60);
    }
    expect(landed.length).toBeGreaterThan(6);
    landed.forEach(({ from, at }, i) => {
      const telegraph = warned[i];
      if (telegraph?.shape.kind !== 'beam') throw new Error('Not announced');
      expect(at - telegraph.startsAt).toBeGreaterThanOrEqual(0.8);
      expect(Vector3.Distance(telegraph.shape.origin, from)).toBeLessThan(1e-6);
      expect(telegraph.shape.length).toBeLessThanOrEqual(2600);
    });
  });
});
