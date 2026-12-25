import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '../collision';

type Point = readonly [x: number, y: number, z: number];

export const sphere = (part: string, [x, y, z]: Point, radius: number): ColliderShape => ({
  kind: 'sphere',
  part,
  center: new Vector3(x, y, z),
  radius,
});

export const capsule = (part: string, from: Point, to: Point, radius: number): ColliderShape => ({
  kind: 'capsule',
  part,
  from: new Vector3(...from),
  to: new Vector3(...to),
  radius,
});

/** Box from its centre and half sizes. */
export const box = (part: string, [x, y, z]: Point, [hx, hy, hz]: Point): ColliderShape => ({
  kind: 'box',
  part,
  center: new Vector3(x, y, z),
  half: new Vector3(hx, hy, hz),
});
