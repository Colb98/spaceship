import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Quaternion } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from './collision';
import type { Entity } from './Entity';
import { rotateToRef } from './mathUtils';

/** A part of a large enemy that the pilot has to shoot, now or later in the fight. */
export interface WeakSpot {
  part: string;
  /** Its id in the panel of the boss: the same as `part`, except on bodies of many entities. */
  zone: string;
  /** Middle of the part, in world space. */
  readonly position: Vector3;
  /** Metres, enough to hold all of it. */
  radius: number;
  /** Radius of a ring that hugs it: less than `radius` for long parts. */
  girth: number;
  /** Shots count now. Otherwise armour still covers it, and something else comes first. */
  isOpen: boolean;
  /** Share of a shot that gets through, 0 to 1. */
  softness: number;
  /** Open, but no shot gets there from where the pilot is: the way is to fly in. */
  isVeiled: boolean;
  /** The enemy dies when this part breaks. */
  isVital: boolean;
  /** On the way to its end. The others only cost it a gun or an engine. */
  isKey: boolean;
}

/** From this size on an enemy is a place with parts to choose from, and no longer one target. */
const LARGE = 25;
/** With more armour than this a shot is as good as wasted. */
export const OPEN_ARMOUR = 0.5;
/** Parts that nobody has to shoot: the shell of a large ship, and what opens by itself. */
const SHELL = new Set(['hull', 'door']);
/** Weapons and engines: worth a shot, but the way to the heart leads over other parts. */
const SIDE_PART = /^(engine|hammer|ladle|prism|hangar|laser|launcher|emitter|horn|coil|leg)/;
/** The mark on a bare hull does not go around the whole ship, metres. */
const HULL_GIRTH = 24;
/** Girth of a capsule as a multiple of its radius. */
const CAPSULE_GIRTH = 1.6;

/** Whether an enemy has parts to aim at. All others are shot as a whole. */
export function hasWeakSpots(entity: Entity): boolean {
  return entity.boundingRadius > LARGE && hasParts(entity);
}

function hasParts({ parts }: Entity): boolean {
  for (const id of parts.ids()) if (!SHELL.has(id)) return true;
  return false;
}

/**
 * Fills `out` with all weak spots that are not broken yet. Its objects are used again. `position`
 * and `rotation` place the entity elsewhere, for pictures between two simulation steps.
 */
export function weakSpotsToRef(
  entity: Entity,
  out: WeakSpot[],
  position: Vector3 = entity.position,
  rotation: Quaternion = entity.rotation,
): WeakSpot[] {
  let count = 0;
  const { parts } = entity;
  if ((entity.boundingRadius > LARGE || entity.isSectioned) && hasParts(entity)) {
    let openCount = 0;
    for (const part of parts.ids()) {
      if (SHELL.has(part)) continue;
      const spot = (out[count] ??= createSpot());
      if (!describe(entity, part, spot, position, rotation)) continue;
      count++;
      if (spot.isOpen) openCount++;
    }
    // A thin hull is what is left to shoot at when no part is open, a bare one always counts.
    const armour = parts.armourOf('hull');
    const isTarget = armour === 0 || (armour <= OPEN_ARMOUR && openCount === 0);
    if (isTarget && parts.isVital('hull')) {
      const spot = (out[count] ??= createSpot());
      if (describe(entity, 'hull', spot, position, rotation)) count++;
    }
  }
  out.length = count;
  return out;
}

/** False for parts that are broken, or are none. */
function describe(
  entity: Entity,
  part: string,
  spot: WeakSpot,
  position: Vector3,
  rotation: Quaternion,
): boolean {
  const { parts, shapes, isUntouchable } = entity;
  if (parts.stateOf(part) === PartState.Broken || !locate(shapes, part, spot)) return false;
  rotateToRef(spot.position, rotation, spot.position).addInPlace(position);
  spot.part = part;
  spot.zone = part;
  // Nothing at all gets through a shield without end, whatever lies under it.
  const isSealed = isUntouchable || parts.shield === Infinity;
  spot.softness = isSealed ? 0 : 1 - parts.armourOf(part);
  spot.isOpen = spot.softness >= 1 - OPEN_ARMOUR;
  spot.isVeiled = false;
  spot.isVital = parts.isVital(part);
  spot.isKey = !SIDE_PART.test(part);
  return entity.refineSpot(spot);
}

const createSpot = (): WeakSpot => ({
  part: '',
  zone: '',
  position: new Vector3(),
  radius: 0,
  girth: 0,
  isOpen: false,
  isVeiled: false,
  softness: 0,
  isVital: false,
  isKey: true,
});

/** The middle of all volumes of a part, in the frame of its owner. False when it has none. */
function locate(shapes: readonly ColliderShape[], part: string, spot: WeakSpot): boolean {
  let count = 0;
  let hasBall = false;
  spot.radius = 0;
  spot.girth = 0;
  spot.position.setAll(0);
  for (const shape of shapes) {
    if (shape.part !== part) continue;
    const isBall = shape.kind === 'sphere' && part !== 'hull';
    // Where there is a ball it is the heart of the part, and what else belongs to it hangs on it.
    if (hasBall && !isBall) continue;
    if (isBall && !hasBall) {
      hasBall = true;
      count = 0;
      spot.radius = 0;
      spot.girth = 0;
      spot.position.setAll(0);
    }
    count++;
    let size: number;
    let girth: number;
    if (shape.kind === 'capsule') {
      Vector3.CenterToRef(shape.from, shape.to, middle);
      size = shape.radius + Vector3.Distance(shape.from, shape.to) / 2;
      girth = Math.min(size, shape.radius * CAPSULE_GIRTH);
    } else {
      middle.copyFrom(shape.center);
      size =
        shape.kind === 'sphere' ? shape.radius : (shape.half.x + shape.half.y + shape.half.z) / 3;
      girth = size;
    }
    spot.radius = Math.max(spot.radius, size);
    spot.girth = Math.max(spot.girth, girth);
    spot.position.addInPlace(middle);
  }
  if (count > 0) spot.position.scaleInPlace(1 / count);
  if (part === 'hull') spot.girth = Math.min(spot.girth, HULL_GIRTH);
  return count > 0;
}

const middle = new Vector3();
