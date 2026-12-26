import { describe, expect, it } from 'vitest';

import { OBSTACLE_VARIANTS } from '@/world/gen/limits';

import { createCrystal } from './crystalShapes';
import { createIceBlock, createRock } from './rockShapes';
import { CUT_STRIDE } from './ShapeMesh';
import type { ShapeLevels, ShapeMesh } from './ShapeMesh';
import { createWreck } from './wreckShapes';

const MATERIALS: Readonly<Record<string, (variant: number) => ShapeLevels>> = {
  rock: (variant) => createRock(String(variant)),
  ice: (variant) => createIceBlock(String(variant)),
  crystal: (variant) => createCrystal(String(variant)),
  wreck: (variant) => createWreck(String(variant), variant),
};

function largestRadius({ positions }: ShapeMesh): number {
  let largest = 0;
  for (let i = 0; i < positions.length; i += 3) {
    largest = Math.max(
      largest,
      Math.hypot(positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0),
    );
  }
  return largest;
}

it('tell the shader which prism each facet of a crystal belongs to', () => {
  for (const { positions, shades, cuts = [] } of createCrystal('0')) {
    expect(cuts).toHaveLength((positions.length / 3) * CUT_STRIDE);
    for (let i = 0; i < positions.length / 3; i++) {
      const [x = 0, y = 0, z = 0, length = 0, ax = 0, ay = 0, az = 0, radius = 0] = cuts.slice(
        i * CUT_STRIDE,
      );
      // The stone at the foot has a mask below 0 and is no prism.
      expect(length > 0).toBe((shades[i * 2 + 1] ?? 0) >= 0);
      if (length === 0) continue;
      const [px = 0, py = 0, pz = 0] = positions.slice(i * 3);
      const along = (px - x) * ax + (py - y) * ay + (pz - z) * az;
      const across = Math.hypot(px - x - along * ax, py - y - along * ay, pz - z - along * az);
      expect(along).toBeGreaterThan(-1e-4);
      expect(along).toBeLessThan(length + 1e-4);
      expect(across).toBeLessThan(radius + 1e-4);
    }
  }
});

describe.each(Object.entries(MATERIALS))('%s shapes', (_, create) => {
  const shapes = Array.from({ length: OBSTACLE_VARIANTS }, (__, i) => create(i));

  it('fill their collision sphere without leaving it far behind', () => {
    for (const [finest] of shapes) {
      if (!finest) throw new Error('A shape has no levels');
      const radius = largestRadius(finest);
      expect(radius).toBeGreaterThan(0.85);
      expect(radius).toBeLessThan(1.3);
    }
  });

  it('get cheaper with every level of detail', () => {
    for (const levels of shapes) {
      expect(levels).toHaveLength(3);
      const triangles = levels.map(({ indices }) => indices.length / 3);
      expect(triangles).toEqual([...triangles].sort((a, b) => b - a));
      expect(triangles[2]).toBeLessThan(1100);
    }
  });

  it('have valid vertices', () => {
    for (const { positions, normals, shades, indices } of shapes.flat()) {
      expect(normals).toHaveLength(positions.length);
      expect(shades).toHaveLength((positions.length / 3) * 2);
      expect(positions.every(Number.isFinite)).toBe(true);
      expect(normals.every(Number.isFinite)).toBe(true);
      expect(Math.max(...indices.slice(0, 3000))).toBeLessThan(positions.length / 3);
    }
  });
});
