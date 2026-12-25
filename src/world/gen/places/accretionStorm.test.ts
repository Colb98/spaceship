import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { discDensity, discFlowToRef } from './accretionStorm';

const DISC = {
  center: new Vector3(0, 0, 30_000),
  normal: Vector3.Up(),
  thickness: 1200,
  speed: 700,
};

describe('accretion storm', () => {
  it('is densest in the plane of the disc and ends above it', () => {
    expect(discDensity(DISC, new Vector3(500, 0, 0))).toBe(1);
    expect(discDensity(DISC, new Vector3(500, 700, 0))).toBeLessThan(1);
    expect(discDensity(DISC, new Vector3(500, -700, 0))).toBeGreaterThan(0);
    expect(discDensity(DISC, new Vector3(500, 1300, 0))).toBe(0);
  });

  it('streams around the black hole', () => {
    const flow = discFlowToRef(DISC, Vector3.Zero(), new Vector3());
    expect(flow.length()).toBeCloseTo(1, 6);
    expect(Math.abs(flow.x)).toBeCloseTo(1, 6);
    const beyond = discFlowToRef(DISC, new Vector3(0, 0, 60_000), new Vector3());
    expect(Vector3.Dot(flow, beyond)).toBeCloseTo(-1, 6);
  });
});
