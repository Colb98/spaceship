import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { findShelter, stormFront, stormHeat, WAKE_LENGTH } from './solarStorm';
import type { SolarStorm } from './solarStorm';

const STORM: SolarStorm = {
  direction: new Vector3(0, 0, 1),
  center: Vector3.Zero(),
  reach: 8000,
  thickness: 1400,
};
const ROCK = { position: { x: 0, y: 0, z: 0 }, radius: 200 };

/** Highest heat at a place while the wave passes. */
function worst(place: Vector3, blockers = [ROCK]): number {
  let heat = 0;
  for (let p = 0; p <= 1; p += 0.005) heat = Math.max(heat, stormHeat(STORM, p, blockers, place));
  return heat;
}

describe('solar storm', () => {
  it('is calm before and after, and sweeps the whole area', () => {
    expect(stormFront(STORM, 0)).toBe(-8000);
    for (const z of [-7000, 0, 7000]) {
      const place = new Vector3(2000, 0, z);
      expect(stormHeat(STORM, 0, [], place)).toBe(0);
      expect(worst(place, [])).toBeGreaterThan(0.95);
    }
    expect(stormHeat(STORM, 1, [], new Vector3(0, 0, -7000))).toBeLessThan(0.02);
  });

  it('reaches places near the star first', () => {
    const arrival = (z: number): number => {
      for (let p = 0; p <= 1; p += 0.002) {
        if (stormHeat(STORM, p, [], new Vector3(0, 0, z)) > 0.5) return p;
      }
      return 2;
    };
    expect(arrival(-4000)).toBeLessThan(arrival(4000));
  });

  it('leaves a wake behind large rocks that closes with distance', () => {
    expect(worst(new Vector3(0, 0, 320))).toBeLessThan(0.05);
    expect(worst(new Vector3(100, 0, 500))).toBeLessThan(0.1);
    // Beside it, in front of it and far behind it there is no shelter.
    expect(worst(new Vector3(320, 0, 320))).toBeGreaterThan(0.95);
    expect(worst(new Vector3(0, 0, -400))).toBeGreaterThan(0.95);
    expect(worst(new Vector3(0, 0, 200 * WAKE_LENGTH + 100))).toBeGreaterThan(0.95);
  });

  it('counts only pieces large enough to hide a ship', () => {
    const small = { position: { x: 0, y: 0, z: 0 }, radius: 20 };
    const large = { position: { x: 9, y: 0, z: 0 }, radius: 90 };
    const star = { id: 'star', position: { x: 0, y: 0, z: 5 }, radius: 5000 };
    const planet = { id: 'planet-0', position: { x: 0, y: 0, z: 5 }, radius: 3000 };
    const found = findShelter([small, large, ROCK], [star, planet]);
    expect(found.map(({ radius }) => radius)).toEqual([3000, 200, 90]);
  });
});
