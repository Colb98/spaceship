import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Quaternion } from '@babylonjs/core/Maths/math.vector';

import { clamp, rotateToRef, unrotateToRef } from './mathUtils';

/** Collision volume in the local space of its owner. `part` names what a hit on it damages. */
export type ColliderShape =
  | { kind: 'sphere'; part: string; center: Vector3; radius: number }
  | { kind: 'capsule'; part: string; from: Vector3; to: Vector3; radius: number }
  | { kind: 'box'; part: string; center: Vector3; half: Vector3 };

export interface Pose {
  readonly position: Vector3;
  readonly rotation: Quaternion;
}

/** Result of a query. The vectors are reused by the owner of the object. */
export class Contact {
  /** Share of the segment travelled before contact, or penetration depth for overlaps. */
  distance = 0;
  part = '';
  readonly point = new Vector3();
  readonly normal = new Vector3();
}

/** First point at which a sphere moving from `start` to `end` touches one of the shapes. */
export function sweepShapes(
  start: Vector3,
  end: Vector3,
  radius: number,
  shapes: readonly ColliderShape[],
  pose: Pose,
  out: Contact,
): boolean {
  start.subtractToRef(pose.position, localStart);
  unrotateToRef(localStart, pose.rotation, localStart);
  end.subtractToRef(pose.position, localEnd);
  unrotateToRef(localEnd, pose.rotation, localEnd);

  let best = Infinity;
  for (const shape of shapes) {
    const t =
      shape.kind === 'sphere'
        ? sweepSphere(localStart, localEnd, shape.center, shape.radius + radius, normal)
        : shape.kind === 'capsule'
          ? sweepCapsule(localStart, localEnd, shape.from, shape.to, shape.radius + radius, normal)
          : sweepBox(localStart, localEnd, shape.center, shape.half, radius, normal);
    if (t >= 0 && t < best) {
      best = t;
      out.part = shape.part;
      out.normal.copyFrom(normal);
    }
  }
  if (best === Infinity) return false;
  out.distance = best;
  rotateToRef(out.normal, pose.rotation, out.normal);
  Vector3.LerpToRef(start, end, best, out.point);
  out.point.subtractInPlace(out.normal.scaleToRef(radius, normal));
  return true;
}

/** Deepest overlap between a sphere and the shapes. The normal points towards the sphere. */
export function overlapShapes(
  center: Vector3,
  radius: number,
  shapes: readonly ColliderShape[],
  pose: Pose,
  out: Contact,
): boolean {
  center.subtractToRef(pose.position, localStart);
  unrotateToRef(localStart, pose.rotation, localStart);
  let best = 0;
  for (const shape of shapes) {
    const depth = overlapShape(localStart, radius, shape);
    if (depth > best) {
      best = depth;
      out.part = shape.part;
      out.normal.copyFrom(normal);
      out.point.copyFrom(closest);
    }
  }
  if (best <= 0) return false;
  out.distance = best;
  rotateToRef(out.normal, pose.rotation, out.normal);
  rotateToRef(out.point, pose.rotation, out.point);
  out.point.addInPlace(pose.position);
  return true;
}

/** Writes `normal` and `closest`, returns the penetration depth (0 or less when apart). */
function overlapShape(p: Vector3, radius: number, shape: ColliderShape): number {
  let shapeRadius = 0;
  if (shape.kind === 'sphere') {
    closest.copyFrom(shape.center);
    shapeRadius = shape.radius;
  } else if (shape.kind === 'capsule') {
    closestOnSegmentToRef(p, shape.from, shape.to, closest);
    shapeRadius = shape.radius;
  } else {
    const { center, half } = shape;
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const dz = p.z - center.z;
    const px = half.x - Math.abs(dx);
    const py = half.y - Math.abs(dy);
    const pz = half.z - Math.abs(dz);
    if (px > 0 && py > 0 && pz > 0) {
      // The centre is inside the box: leave through the nearest face.
      closest.copyFrom(p);
      const least = Math.min(px, py, pz);
      if (least === px) normal.set(Math.sign(dx) || 1, 0, 0);
      else if (least === py) normal.set(0, Math.sign(dy) || 1, 0);
      else normal.set(0, 0, Math.sign(dz) || 1);
      return radius + least;
    }
    closest.set(
      center.x + clamp(dx, -half.x, half.x),
      center.y + clamp(dy, -half.y, half.y),
      center.z + clamp(dz, -half.z, half.z),
    );
  }
  p.subtractToRef(closest, normal);
  const distance = normal.length();
  if (distance > 1e-6) normal.scaleInPlace(1 / distance);
  else normal.set(0, 1, 0);
  closest.addInPlaceFromFloats(
    normal.x * shapeRadius,
    normal.y * shapeRadius,
    normal.z * shapeRadius,
  );
  return radius + shapeRadius - distance;
}

/** Share of the segment before it enters the sphere, 0 when it starts inside, -1 for a miss. */
export function sweepSphere(
  start: Vector3,
  end: Vector3,
  center: Vector3,
  radius: number,
  outNormal: Vector3,
): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dz = end.z - start.z;
  const mx = start.x - center.x;
  const my = start.y - center.y;
  const mz = start.z - center.z;
  const c = mx * mx + my * my + mz * mz - radius * radius;
  if (c <= 0) {
    outNormal.set(mx, my, mz);
    if (outNormal.lengthSquared() < 1e-12) outNormal.set(-dx, -dy, -dz);
    outNormal.normalize();
    return 0;
  }
  const a = dx * dx + dy * dy + dz * dz;
  const b = mx * dx + my * dy + mz * dz;
  if (a < 1e-12 || b >= 0) return -1;
  const discriminant = b * b - a * c;
  if (discriminant < 0) return -1;
  const t = (-b - Math.sqrt(discriminant)) / a;
  if (t > 1) return -1;
  outNormal.set((mx + dx * t) / radius, (my + dy * t) / radius, (mz + dz * t) / radius);
  return t;
}

function sweepCapsule(
  start: Vector3,
  end: Vector3,
  from: Vector3,
  to: Vector3,
  radius: number,
  outNormal: Vector3,
): number {
  closestOnSegmentToRef(start, from, to, scratch);
  if (Vector3.DistanceSquared(start, scratch) <= radius * radius) {
    start.subtractToRef(scratch, outNormal);
    if (outNormal.lengthSquared() < 1e-12) outNormal.set(0, 1, 0);
    outNormal.normalize();
    return 0;
  }
  let best = Infinity;
  // Side of the cylinder: solve in the plane across the axis.
  to.subtractToRef(from, axis);
  const axisLength = axis.length();
  if (axisLength > 1e-6) {
    axis.scaleInPlace(1 / axisLength);
    end.subtractToRef(start, delta);
    start.subtractToRef(from, offset);
    const deltaAlong = Vector3.Dot(delta, axis);
    const offsetAlong = Vector3.Dot(offset, axis);
    const ax = delta.x - axis.x * deltaAlong;
    const ay = delta.y - axis.y * deltaAlong;
    const az = delta.z - axis.z * deltaAlong;
    const bx = offset.x - axis.x * offsetAlong;
    const by = offset.y - axis.y * offsetAlong;
    const bz = offset.z - axis.z * offsetAlong;
    const a = ax * ax + ay * ay + az * az;
    const b = ax * bx + ay * by + az * bz;
    const c = bx * bx + by * by + bz * bz - radius * radius;
    const discriminant = b * b - a * c;
    if (a > 1e-12 && discriminant >= 0) {
      const t = (-b - Math.sqrt(discriminant)) / a;
      const along = offsetAlong + deltaAlong * t;
      if (t >= 0 && t <= 1 && along >= 0 && along <= axisLength) {
        best = t;
        outNormal.set((bx + ax * t) / radius, (by + ay * t) / radius, (bz + az * t) / radius);
      }
    }
  }
  for (const cap of [from, to]) {
    const t = sweepSphere(start, end, cap, radius, capNormal);
    if (t >= 0 && t < best) {
      best = t;
      outNormal.copyFrom(capNormal);
    }
  }
  return best === Infinity ? -1 : best;
}

function sweepBox(
  start: Vector3,
  end: Vector3,
  center: Vector3,
  half: Vector3,
  radius: number,
  outNormal: Vector3,
): number {
  let enter = -Infinity;
  let exit = Infinity;
  let enterAxis = 0;
  let enterSign = 1;
  for (let i = 0; i < 3; i++) {
    const s = component(start, i) - component(center, i);
    const d = component(end, i) - component(start, i);
    const h = component(half, i) + radius;
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(s) > h) return -1;
      continue;
    }
    const near = (d > 0 ? -h - s : h - s) / d;
    const far = (d > 0 ? h - s : -h - s) / d;
    if (near > enter) {
      enter = near;
      enterAxis = i;
      enterSign = d > 0 ? -1 : 1;
    }
    exit = Math.min(exit, far);
    if (enter > exit) return -1;
  }
  if (exit < 0 || enter > 1) return -1;
  outNormal.set(
    enterAxis === 0 ? enterSign : 0,
    enterAxis === 1 ? enterSign : 0,
    enterAxis === 2 ? enterSign : 0,
  );
  return Math.max(0, enter);
}

function component(v: Vector3, index: number): number {
  return index === 0 ? v.x : index === 1 ? v.y : v.z;
}

export function closestOnSegmentToRef(
  p: Vector3,
  from: Vector3,
  to: Vector3,
  out: Vector3,
): Vector3 {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  const t =
    lengthSquared < 1e-12
      ? 0
      : clamp(
          ((p.x - from.x) * dx + (p.y - from.y) * dy + (p.z - from.z) * dz) / lengthSquared,
          0,
          1,
        );
  return out.set(from.x + dx * t, from.y + dy * t, from.z + dz * t);
}

const localStart = new Vector3();
const localEnd = new Vector3();
const normal = new Vector3();
const capNormal = new Vector3();
const closest = new Vector3();
const scratch = new Vector3();
const axis = new Vector3();
const delta = new Vector3();
const offset = new Vector3();
