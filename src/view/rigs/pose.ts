import { Quaternion } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import type { Entity } from '@/gameplay/Entity';
import { damp, dampFactor } from '@/gameplay/mathUtils';

import type { ModelInstance } from '../ModelLibrary';

/** Turns a part about its pivot towards a pose. `half` = seconds for half of the way. */
export function pose(
  model: ModelInstance,
  id: string,
  yaw: number,
  pitch: number,
  roll: number,
  half: number,
  dt: number,
): void {
  const node = model.parts.get(id)?.node;
  if (!node) return;
  Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, goal);
  node.rotationQuaternion ??= new Quaternion();
  Quaternion.SlerpToRef(
    node.rotationQuaternion,
    goal,
    dampFactor(half, dt),
    node.rotationQuaternion,
  );
}

/** Metal heats up and cools down, it does not switch. */
export function warm(
  model: ModelInstance,
  id: string,
  level: number,
  dt: number,
  half = 0.35,
): void {
  const part = model.parts.get(id);
  if (part) part.setStripGlow(damp(part.stripGlow, level, half, dt));
}

export const works = (entity: Entity, part: string): boolean =>
  entity.parts.stateOf(part) !== PartState.Broken;

const goal = new Quaternion();
