import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from './collision';
import type { Entity } from './Entity';
import { rotateToRef } from './mathUtils';

/** A part of a large enemy that the pilot has to shoot, now or later in the fight. */
export interface WeakSpot {
  readonly part: string;
  /** Middle of the part, in world space. */
  readonly position: Vector3;
  /** Metres. */
  radius: number;
  /** Shots do full damage now. Otherwise armour still covers it, and something else comes first. */
  isOpen: boolean;
  /** The enemy dies when this part breaks. */
  isVital: boolean;
}

/** From this size on an enemy is a place with parts to choose from, and no longer one target. */
const LARGE = 25;
/** With more armour than this a shot is as good as wasted. */
const OPEN_ARMOUR = 0.5;
/** Parts that nobody has to shoot: the shell of a large ship, and what opens by itself. */
const SHELL = new Set(['hull', 'door']);

/** Whether an enemy has parts to aim at. All others are shot as a whole. */
export function hasWeakSpots({ parts, boundingRadius }: Entity): boolean {
  let count = 0;
  for (const id of parts.ids()) if (!SHELL.has(id)) count++;
  return count > 0 && boundingRadius > LARGE;
}

/** Fills `out` with all weak spots that are not broken yet. Its objects are used again. */
export function weakSpotsToRef(entity: Entity, out: WeakSpot[]): WeakSpot[] {
  let count = 0;
  if (hasWeakSpots(entity)) {
    const { parts, shapes, isUntouchable } = entity;
    for (const part of parts.ids()) {
      if (SHELL.has(part) || parts.stateOf(part) === PartState.Broken) continue;
      const spot = (out[count] ??= createSpot());
      if (!locate(shapes, part, spot)) continue;
      rotateToRef(spot.position, entity.rotation, spot.position).addInPlace(entity.position);
      Object.assign(spot, {
        part,
        isOpen: !isUntouchable && parts.armourOf(part) < OPEN_ARMOUR,
        isVital: parts.isVital(part),
      });
      count++;
    }
  }
  out.length = count;
  return out;
}

const createSpot = (): WeakSpot => ({
  part: '',
  position: new Vector3(),
  radius: 0,
  isOpen: false,
  isVital: false,
});

/** The middle of all volumes of a part, in the frame of its owner. False when it has none. */
function locate(shapes: readonly ColliderShape[], part: string, spot: WeakSpot): boolean {
  let count = 0;
  spot.radius = 0;
  spot.position.setAll(0);
  for (const shape of shapes) {
    if (shape.part !== part) continue;
    count++;
    if (shape.kind === 'capsule') {
      Vector3.CenterToRef(shape.from, shape.to, middle);
      spot.radius = Math.max(
        spot.radius,
        shape.radius + Vector3.Distance(shape.from, shape.to) / 2,
      );
    } else {
      middle.copyFrom(shape.center);
      const size =
        shape.kind === 'sphere' ? shape.radius : (shape.half.x + shape.half.y + shape.half.z) / 3;
      spot.radius = Math.max(spot.radius, size);
    }
    spot.position.addInPlace(middle);
  }
  if (count > 0) spot.position.scaleInPlace(1 / count);
  return count > 0;
}

const middle = new Vector3();
