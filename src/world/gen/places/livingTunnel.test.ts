import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { Contact } from '@/gameplay/collision';
import { World } from '@/gameplay/World';

import {
  generateLivingTunnel,
  LivingTunnelHazard,
  secondsUntilOpen,
  valveOpenness,
} from './livingTunnel';
import type { LivingTunnel } from './livingTunnel';
import { addPlaceObstacles, AT_ORIGIN } from './place';

const contact = new Contact();

function build(seed: string): [LivingTunnel, World, LivingTunnelHazard] {
  const tunnel = generateLivingTunnel(seed);
  const world = new World('test');
  addPlaceObstacles(world, AT_ORIGIN, tunnel.obstacles);
  return [tunnel, world, new LivingTunnelHazard(tunnel)];
}

/** First moment from `from` on at which a condition on the openness holds. */
function find(tunnel: LivingTunnel, index: number, isWanted: (open: number) => boolean): number {
  const valve = tunnel.valves[index];
  if (!valve) throw new Error('No such valve');
  for (let t = 0; t < 40; t += 0.05) if (isWanted(valveOpenness(valve, t))) return t;
  throw new Error('Never happens');
}

describe('generateLivingTunnel', () => {
  it('gives the same tunnel for the same seed', () => {
    expect(generateLivingTunnel('same')).toEqual(generateLivingTunnel('same'));
  });

  it.each(['a', 'b', 'c', '4-4'])('is wide enough and closed all around (seed %s)', (seed) => {
    const [tunnel, world, hazard] = build(seed);
    for (const { radius } of tunnel.rings) {
      expect(radius).toBeGreaterThan(40);
      expect(radius).toBeLessThan(95);
    }
    // All valves open: a sphere of 30 m passes from end to end.
    tunnel.valves.forEach((valve, i) => {
      const ring = tunnel.rings[valve.ring];
      if (!ring) throw new Error('Valve without ring');
      world.time = find(tunnel, i, (open) => open === 1);
      hazard.step(world);
      const from = ring.center.subtract(ring.tangent.scale(40));
      const to = ring.center.add(ring.tangent.scale(40));
      expect(world.obstacles.sweep(from, to, 26, contact)).toBeNull();
    });
    // Nothing leaves through the wall.
    for (let i = 3; i < tunnel.rings.length - 3; i += 2) {
      const ring = tunnel.rings[i];
      if (!ring) continue;
      for (let k = 0; k < 30; k++) {
        const angle = (k / 30) * 2 * Math.PI;
        const out = ring.side.scale(Math.cos(angle)).add(ring.up.scale(Math.sin(angle)));
        const end = ring.center.add(out.scale(ring.radius + 20));
        expect(world.obstacles.sweep(ring.center, end, 0.3, contact)).not.toBeNull();
      }
    }
  });

  it.each(['a', 'b', 'c', '4-4', '4-1', 'z7'])('has a free path (seed %s)', (seed) => {
    // Valves start open and stay so without their hazard.
    const [tunnel, world] = build(seed);
    tunnel.path.forEach((point, i) => {
      const next = tunnel.path[i + 1];
      if (next) expect(world.obstacles.sweep(point, next, 24, contact)).toBeNull();
    });
  });

  it('closes its valves for ships', () => {
    const [tunnel, world, hazard] = build('valves');
    tunnel.valves.forEach((valve, i) => {
      const ring = tunnel.rings[valve.ring];
      if (!ring) throw new Error('Valve without ring');
      world.time = find(tunnel, i, (open) => open === 0) + 0.2;
      hazard.step(world);
      for (const offset of [Vector3.Zero(), ring.side.scale(18), ring.up.scale(-25)]) {
        const from = ring.center.subtract(ring.tangent.scale(40)).add(offset);
        const to = ring.center.add(ring.tangent.scale(40)).add(offset);
        expect(world.obstacles.sweep(from, to, 2.3, contact)).not.toBeNull();
      }
      expect(secondsUntilOpen(valve, world.time)).toBeGreaterThan(1);
      expect(valveOpenness(valve, world.time + secondsUntilOpen(valve, world.time) + 0.01)).toBe(1);
    });
  });
});
