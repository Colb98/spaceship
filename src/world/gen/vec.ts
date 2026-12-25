import type { Rng } from '@/core/Rng';

import type { Bearing } from './spec';
import type { Quat, Vec3 } from './types';

// Small vector maths on plain objects. Generation runs once, so allocation does not matter.

const DEGREES = Math.PI / 180;

export function vec(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subtract(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Vec3, factor: number): Vec3 {
  return { x: a.x * factor, y: a.y * factor, z: a.z * factor };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

export function length(a: Vec3): number {
  return Math.sqrt(dot(a, a));
}

export function distance(a: Vec3, b: Vec3): number {
  return length(subtract(a, b));
}

export function normalize(a: Vec3): Vec3 {
  const size = length(a);
  return size > 0 ? scale(a, 1 / size) : { x: 0, y: 1, z: 0 };
}

/** Unit vector towards a bearing: yaw to the right of +Z, pitch above the horizon. */
export function bearingDirection({ yaw, pitch }: Bearing): Vec3 {
  const y = yaw * DEGREES;
  const p = pitch * DEGREES;
  return { x: Math.sin(y) * Math.cos(p), y: Math.sin(p), z: Math.cos(y) * Math.cos(p) };
}

/** Upright axis leaned by degrees: `away` from the start point and to the `right` of it. */
export function leanedAxis(away: number, right: number): Vec3 {
  const a = away * DEGREES;
  const r = right * DEGREES;
  return normalize({ x: Math.sin(r), y: Math.cos(r) * Math.cos(a), z: Math.sin(a) });
}

/** Two unit vectors that span the plane across a unit normal. */
export function planeAxes(normal: Vec3): [Vec3, Vec3] {
  const helper = Math.abs(normal.y) < 0.9 ? vec(0, 1, 0) : vec(1, 0, 0);
  const u = normalize(cross(helper, normal));
  return [u, cross(normal, u)];
}

export function randomDirection(rng: Rng): Vec3 {
  const y = rng.range(-1, 1);
  const angle = rng.range(0, 2 * Math.PI);
  const r = Math.sqrt(1 - y * y);
  return { x: r * Math.cos(angle), y, z: r * Math.sin(angle) };
}

/** Uniformly distributed rotation. */
export function randomRotation(rng: Rng): Quat {
  const x = rng.gaussian();
  const y = rng.gaussian();
  const z = rng.gaussian();
  const w = rng.gaussian();
  const size = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
  return { x: x / size, y: y / size, z: z / size, w: w / size };
}

/** Angle between two unit vectors in radians. */
export function angleBetween(a: Vec3, b: Vec3): number {
  return Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
}
