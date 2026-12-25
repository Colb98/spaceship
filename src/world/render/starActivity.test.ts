import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { Rng } from '@/core/Rng';

import { SPOT_COUNT } from './glsl/star';
import { createLoops, placeSpots, spotList } from './starActivity';
import type { Activity } from './starActivity';

const ACTIVITY: Activity = { pairs: 8, sizes: [0.035, 0.075], strands: 12, height: 0.7 };
const FRONT = new Vector3(0.3, -0.35, 0.8).normalize();

describe('star activity', () => {
  it('shows spots on the side that the player sees, and loops at its edge', () => {
    const pairs = placeSpots(ACTIVITY, FRONT, new Rng('test'));
    const facing = pairs.map(({ from }) => Vector3.Dot(from, FRONT));
    expect(facing.filter((x) => x > 0.35).length).toBeGreaterThanOrEqual(3);
    expect(facing.filter((x) => Math.abs(x) < 0.3).length).toBeGreaterThanOrEqual(3);
    for (const { from, to } of pairs) {
      expect(from.length()).toBeCloseTo(1, 5);
      expect(to.length()).toBeCloseTo(1, 5);
    }
  });

  it('never hands the shader more spots than it has room for', () => {
    const many = placeSpots({ ...ACTIVITY, pairs: 30 }, FRONT, new Rng('test'));
    const list = spotList(many);
    expect(list).toHaveLength(SPOT_COUNT * 4);
    expect(list.every(Number.isFinite)).toBe(true);
  });

  it('lets every loop start and end at the surface and rise above it', () => {
    const { shape, traits } = createLoops(
      placeSpots(ACTIVITY, FRONT, new Rng('test')),
      ACTIVITY,
      new Rng('loops'),
    );
    const positions = shape.positions ?? [];
    const corners = positions.length / 3;
    expect(traits).toHaveLength(corners * 4);
    const perLoop = corners / (ACTIVITY.pairs * ACTIVITY.strands);
    const height = (corner: number): number => Vector3.FromArray(positions, corner * 3).length();
    for (let first = 0; first < corners; first += perLoop) {
      expect(height(first)).toBeCloseTo(1, 1);
      expect(height(first + perLoop - 1)).toBeCloseTo(1, 1);
      expect(height(first + Math.floor(perLoop / 2))).toBeGreaterThan(1.01);
    }
  });
});
