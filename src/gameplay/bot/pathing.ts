import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Contact, sweepShapes } from '../collision';
import { heightOver } from '../enemies/GunTower';
import type { GunTower } from '../enemies/GunTower';
import type { RadarDish } from '../enemies/RadarDish';
import { FortPlate, PLATE_HALF } from '../FortPlate';
import { clamp, forwardToRef, rightToRef, rotateToRef, unrotateToRef, upToRef } from '../mathUtils';
import type { World } from '../World';

/**
 * Low approach to a gun that cannot aim down: first sink below its barrels at a distance, then
 * come in flat over the ground. Returns false when the ship is already below them.
 */
export function steerBelowGuns(tower: GunTower, from: Vector3, out: Vector3): boolean {
  if (!tower.covers(from)) return false;
  upToRef(tower.rotation, axis);
  const height = heightOver(tower, from);
  from.subtractToRef(tower.position, offset);
  offset.subtractInPlace(axis.scaleToRef(height, scratch));
  const flat = Math.max(offset.length(), 1);
  if (flat < 160) return false;
  // A point on the way in that lies in the shadow of the barrels.
  const near = Math.max(flat * 0.6, 150);
  const safeHeight = 11 + near * Math.tan(tower.minElevation) * 0.55;
  offset.scaleInPlace(near / flat);
  out.copyFrom(tower.position).addInPlace(offset).addInPlace(axis.scaleInPlace(safeHeight));
  out.subtractInPlace(from);
  return true;
}

/**
 * Dishes sweep their light along the ground: straight above them it stays dark. Climbs there
 * first; returns false once the ship is high enough to turn its guns on the dish.
 */
export function steerAboveDish(dish: RadarDish, from: Vector3, out: Vector3): boolean {
  upToRef(dish.rotation, axis);
  const height = heightOver(dish, from);
  from.subtractToRef(dish.position, offset);
  offset.subtractInPlace(axis.scaleToRef(height, scratch));
  const flat = Math.max(offset.length(), 1);
  if (height > 120 && flat < height * 1.6) return false;
  // Up along a steep line, not through the middle of the sweep.
  const near = Math.min(flat, 130);
  out.copyFrom(dish.position).addInPlace(offset.scaleInPlace(near / flat));
  out.addInPlace(axis.scaleInPlace(300)).subtractInPlace(from);
  return true;
}

/**
 * Way round a plate of the fortress that stands between the ship and what it wants to reach:
 * towards the edge that is nearest. Returns false when the way is free.
 */
export function steerAround(world: World, from: Vector3, goal: Vector3, out: Vector3): boolean {
  let plate: FortPlate | null = null;
  let first = Infinity;
  for (const entity of world.entities) {
    if (!(entity instanceof FortPlate)) continue;
    // From above to something that stands on it there is nothing in the way.
    const isOver = heightOver(entity, from) > PLATE_HALF.y && heightOver(entity, goal) > 0;
    if (isOver || !sweepShapes(from, goal, 9, entity.shapes, entity, contact)) continue;
    if (contact.distance > 0.97 || contact.distance >= first) continue;
    first = contact.distance;
    plate = entity;
  }
  if (!plate) return false;
  from.subtractToRef(plate.position, offset);
  unrotateToRef(offset, plate.rotation, offset);
  goal.subtractToRef(plate.position, scratch);
  unrotateToRef(scratch, plate.rotation, scratch);
  // Leave over the side that is nearest on the whole way, level with the far face.
  const x = offset.x * 0.5 + scratch.x;
  const z = offset.z * 0.5 + scratch.z;
  const reach = PLATE_HALF.x + 75;
  const isBeyond = Math.max(Math.abs(offset.x), Math.abs(offset.z)) > PLATE_HALF.x + 40;
  const height = isBeyond ? Math.sign(scratch.y) * 60 : Math.sign(offset.y || 1) * 60;
  if (Math.abs(x) > Math.abs(z)) out.set(Math.sign(x) * reach, height, offset.z * 0.7);
  else out.set(offset.x * 0.7, height, Math.sign(z || 1) * reach);
  rotateToRef(out, plate.rotation, out).addInPlace(plate.position).subtractInPlace(from);
  return true;
}

/**
 * Looks for the widest gap between the red beams that cross the way ahead. `frame` is the middle
 * of the trench with its axis along local Z; the ship stays within `halfWidth` and `halfHeight`
 * of it. Writes the point to fly through, or returns false when nothing is in the way.
 */
export function findGap(
  world: World,
  from: Vector3,
  frame: { rotation: Parameters<typeof forwardToRef>[0]; middle: Vector3 },
  halfWidth: number,
  halfHeight: number,
  lookAhead: number,
  out: Vector3,
): boolean {
  forwardToRef(frame.rotation, axis);
  rightToRef(frame.rotation, sideways);
  upToRef(frame.rotation, upwards);
  from.subtractToRef(frame.middle, offset);
  const along = Vector3.Dot(offset, axis);
  const bars: { x0: number; y0: number; x1: number; y1: number; radius: number; z: number }[] = [];
  let nearest = Infinity;
  for (const { shape } of world.telegraphs.active) {
    if (shape.kind !== 'beam' && shape.kind !== 'corridor') continue;
    if (Math.abs(Vector3.Dot(shape.direction, axis)) > 0.5) continue;
    shape.origin.subtractToRef(frame.middle, scratch);
    const z = Vector3.Dot(scratch, axis) - along;
    if (z < -15 || z > lookAhead) continue;
    nearest = Math.min(nearest, z);
    const x0 = Vector3.Dot(scratch, sideways);
    const y0 = Vector3.Dot(scratch, upwards);
    const x1 = x0 + Vector3.Dot(shape.direction, sideways) * shape.length;
    const y1 = y0 + Vector3.Dot(shape.direction, upwards) * shape.length;
    bars.push({ x0, y0, x1, y1, radius: shape.radius, z });
  }
  // Only the next wall counts: the one after it comes with a gap of its own.
  const wall = bars.filter(({ z }) => z < nearest + 30);
  if (wall.length === 0) return false;
  const x = Vector3.Dot(offset, sideways);
  const y = Vector3.Dot(offset, upwards);
  let best = -Infinity;
  for (let i = -4; i <= 4; i++) {
    for (let j = -3; j <= 3; j++) {
      const px = (i / 4) * halfWidth;
      const py = (j / 3) * halfHeight;
      let room = 40;
      for (const bar of wall) {
        const dx = bar.x1 - bar.x0;
        const dy = bar.y1 - bar.y0;
        const t = clamp(
          ((px - bar.x0) * dx + (py - bar.y0) * dy) / Math.max(dx * dx + dy * dy, 1),
          0,
          1,
        );
        const gap = Math.hypot(px - bar.x0 - dx * t, py - bar.y0 - dy * t) - bar.radius;
        room = Math.min(room, gap);
      }
      const score = Math.min(room, 14) * 5 - Math.hypot(px - x, py - y) * 0.5;
      if (score <= best) continue;
      best = score;
      out
        .copyFrom(frame.middle)
        .addInPlace(axis.scaleToRef(along + Math.max(nearest, 25), scratch))
        .addInPlace(sideways.scaleToRef(px, scratch))
        .addInPlace(upwards.scaleToRef(py, scratch));
    }
  }
  return true;
}

const contact = new Contact();
const offset = new Vector3();
const axis = new Vector3();
const scratch = new Vector3();
const sideways = new Vector3();
const upwards = new Vector3();
