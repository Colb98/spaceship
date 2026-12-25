import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** 0 below `from`, 1 above `to`, smooth in between. */
export function smoothstep(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Share of the remaining distance covered in `dt` by an exponential approach. */
export function dampFactor(timeConstant: number, dt: number): number {
  return timeConstant <= 0 ? 1 : 1 - Math.exp(-dt / timeConstant);
}

/** Moves a value towards a target; after `timeConstant` seconds 63% of the gap is closed. */
export function damp(current: number, target: number, timeConstant: number, dt: number): number {
  return current + (target - current) * dampFactor(timeConstant, dt);
}

/** Rotates `v` by `q` into `out`. `out` may be `v`. */
export function rotateToRef(v: Vector3, q: Quaternion, out: Vector3): Vector3 {
  return rotateXyz(v.x, v.y, v.z, q.x, q.y, q.z, q.w, out);
}

/** Rotates `v` by the inverse of the unit quaternion `q` into `out`. `out` may be `v`. */
export function unrotateToRef(v: Vector3, q: Quaternion, out: Vector3): Vector3 {
  return rotateXyz(v.x, v.y, v.z, -q.x, -q.y, -q.z, q.w, out);
}

function rotateXyz(
  x: number,
  y: number,
  z: number,
  qx: number,
  qy: number,
  qz: number,
  qw: number,
  out: Vector3,
): Vector3 {
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out.x = x + qw * tx + (qy * tz - qz * ty);
  out.y = y + qw * ty + (qz * tx - qx * tz);
  out.z = z + qw * tz + (qx * ty - qy * tx);
  return out;
}

export function forwardToRef(q: Quaternion, out: Vector3): Vector3 {
  return rotateXyz(0, 0, 1, q.x, q.y, q.z, q.w, out);
}

export function rightToRef(q: Quaternion, out: Vector3): Vector3 {
  return rotateXyz(1, 0, 0, q.x, q.y, q.z, q.w, out);
}

export function upToRef(q: Quaternion, out: Vector3): Vector3 {
  return rotateXyz(0, 1, 0, q.x, q.y, q.z, q.w, out);
}

const turn = new Quaternion();

/** Turns `q` about one of its own axes: x pitches the nose down, y turns right, z rolls left. */
export function turnLocal(q: Quaternion, axis: 'x' | 'y' | 'z', angle: number): void {
  const s = Math.sin(angle / 2);
  turn.set(axis === 'x' ? s : 0, axis === 'y' ? s : 0, axis === 'z' ? s : 0, Math.cos(angle / 2));
  q.multiplyToRef(turn, q);
}

const errorQuaternion = new Quaternion();

/** Rotation from `from` to `to` as a rotation vector (axis times angle) in the frame of `from`. */
export function rotationErrorToRef(from: Quaternion, to: Quaternion, out: Vector3): Vector3 {
  errorQuaternion.set(-from.x, -from.y, -from.z, from.w);
  errorQuaternion.multiplyToRef(to, errorQuaternion);
  let { x, y, z, w } = errorQuaternion;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.sqrt(x * x + y * y + z * z);
  const scale = s < 1e-6 ? 2 : (2 * Math.atan2(s, w)) / s;
  return out.set(x * scale, y * scale, z * scale);
}

/** Orientation whose forward axis is `direction` and whose up axis is as close to `up` as possible. */
export function lookRotationToRef(direction: Vector3, up: Vector3, out: Quaternion): Quaternion {
  Vector3.CrossToRef(up, direction, right);
  if (right.lengthSquared() < 1e-8) {
    right.set(direction.z, 0, -direction.x);
    if (right.lengthSquared() < 1e-8) right.set(1, 0, 0);
  }
  right.normalize();
  Vector3.CrossToRef(direction, right, realUp);
  return Quaternion.RotationQuaternionFromAxisToRef(right, realUp, direction, out);
}

const right = new Vector3();
const realUp = new Vector3();
