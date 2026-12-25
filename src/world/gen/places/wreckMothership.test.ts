import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { Contact } from '@/gameplay/collision';
import { World } from '@/gameplay/World';

import { addPlaceObstacles, AT_ORIGIN, toWorld } from './place';
import type { Placement } from './place';
import {
  generateMothership,
  leavesSection,
  PATH_CLEARANCE,
  TUNNEL_APOTHEM,
} from './wreckMothership';
import type { Mothership } from './wreckMothership';

const SEEDS = ['a', 'b', 'c', 'd', 'e', '6-1'];

function build(seed: string, placement: Readonly<Placement> = AT_ORIGIN): [Mothership, World] {
  const ship = generateMothership(seed);
  const world = new World('test');
  addPlaceObstacles(world, placement, ship.obstacles);
  return [ship, world];
}

describe('generateMothership', () => {
  it('gives the same wreck for the same seed', () => {
    expect(generateMothership('same')).toEqual(generateMothership('same'));
  });

  it.each(SEEDS)('leaves the path free for ships (seed %s)', (seed) => {
    const [ship, world] = build(seed);
    const contact = new Contact();
    for (let i = 1; i < ship.path.length; i++) {
      const from = ship.path[i - 1];
      const to = ship.path[i];
      if (!from || !to) continue;
      const hit = world.obstacles.sweep(from, to, PATH_CLEARANCE - 2, contact);
      expect(hit, `step ${String(i)} of ${String(ship.path.length)}`).toBeNull();
    }
  });

  it.each(SEEDS)('is a long tunnel with walls and gaps (seed %s)', (seed) => {
    const [ship, world] = build(seed);
    let length = 0;
    for (let i = 1; i < ship.path.length; i++) {
      const from = ship.path[i - 1];
      const to = ship.path[i];
      if (from && to) length += Vector3.Distance(from, to);
    }
    expect(length).toBeGreaterThan(1400);
    expect(length).toBeLessThan(1900);

    // Rays to all sides from the middle: most meet a wall, some the sky.
    const contact = new Contact();
    let walls = 0;
    let sky = 0;
    let leaving = 0;
    let wrong = 0;
    for (const section of ship.sections) {
      for (let z = -0.45; z <= 0.45; z += 0.05) {
        for (let k = 0; k < 16; k++) {
          const angle = (k / 16) * 2 * Math.PI + 0.1;
          const out = new Vector3(Math.cos(angle), Math.sin(angle), 0);
          const start = new Vector3(0, 0, z * section.length);
          const from = start.applyRotationQuaternion(section.rotation).add(section.position);
          const to = start
            .add(out.scale(TUNNEL_APOTHEM + 6))
            .applyRotationQuaternion(section.rotation)
            .add(section.position);
          const isBlocked = world.obstacles.sweep(from, to, 0.5, contact) !== null;
          if (isBlocked) walls++;
          else sky++;
          // Light may only leave where there is no plate.
          if (leavesSection(ship, section, start, out)) leaving++;
          if (leavesSection(ship, section, start, out) && isBlocked) wrong++;
        }
      }
    }
    expect(walls / (walls + sky)).toBeGreaterThan(0.6);
    expect(sky / (walls + sky)).toBeGreaterThan(0.05);
    // Fallen girders and passage walls stop ships but are left out of the light.
    expect(leaving).toBeGreaterThan(5);
    expect(wrong).toBeLessThan(leaving * 0.35);
  });

  it('can be placed anywhere', () => {
    const placement = {
      position: new Vector3(3000, -500, 1200),
      rotation: Quaternion.RotationYawPitchRoll(1.1, 0.3, 0),
    };
    const [ship, world] = build('placed', placement);
    const contact = new Contact();
    const section = ship.sections[2];
    if (!section) throw new Error('No middle section');
    const out = (x: number): Vector3 =>
      toWorld(
        placement,
        new Vector3(x, 0, -section.length / 2 + 45)
          .applyRotationQuaternion(section.rotation)
          .add(section.position),
      );
    const hits = [-1, 1].map((s) => world.obstacles.sweep(out(0), out(s * 130), 1, contact));
    expect(hits.some((hit) => hit !== null)).toBe(true);
    for (const obstacle of world.obstacles.all.values()) {
      expect(Vector3.Distance(obstacle.position, placement.position)).toBeLessThan(ship.radius);
    }
  });

  it('keeps loose pieces away from the path', () => {
    const ship = generateMothership('debris');
    expect(ship.debris.length).toBeGreaterThan(30);
    for (const { position, radius } of ship.debris) {
      const at = new Vector3(position.x, position.y, position.z);
      const nearest = Math.min(...ship.path.map((point) => Vector3.Distance(point, at)));
      expect(nearest).toBeGreaterThan(PATH_CLEARANCE + radius - 1);
    }
  });
});
