import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

/** Hit volumes a telegraph can announce. The visual must match the volume exactly. */
export type TelegraphShape =
  | { kind: 'beam'; origin: Vector3; direction: Vector3; length: number; radius: number }
  | { kind: 'corridor'; origin: Vector3; direction: Vector3; length: number; radius: number }
  | { kind: 'sphere'; center: Vector3; radius: number }
  | { kind: 'cone'; origin: Vector3; direction: Vector3; length: number; halfAngle: number };

/**
 * Red warning shown before a heavy attack lands. The simulation owns the object and may move
 * its vectors while the attack still tracks; `isLocked` turns true when it stops tracking.
 */
export interface Telegraph {
  readonly id: number;
  readonly ownerId: number;
  readonly shape: TelegraphShape;
  /** Simulation time in seconds at which the warning appeared. */
  readonly startsAt: number;
  /** Simulation time in seconds at which the attack lands. */
  readonly landsAt: number;
  isLocked: boolean;
}

/** Shortest warning allowed for any heavy attack, in seconds. */
export const MIN_TELEGRAPH_SECONDS = 0.8;
