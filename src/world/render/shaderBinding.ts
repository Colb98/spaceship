import type { Effect } from '@babylonjs/core/Materials/effect';

import type { Rgb, Vec3 } from '@/world/gen/types';

export function setVec3(effect: Effect, name: string, { x, y, z }: Vec3): void {
  effect.setFloat3(name, x, y, z);
}

export function setRgb(effect: Effect, name: string, [r, g, b]: Rgb): void {
  effect.setFloat3(name, r, g, b);
}
