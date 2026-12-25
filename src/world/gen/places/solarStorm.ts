import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { clamp, smoothstep } from '@/gameplay/mathUtils';

/** Something large enough to hide behind. */
export interface StormBlocker {
  position: { x: number; y: number; z: number };
  radius: number;
}

/** A wave of fire from the star. It sweeps over the area while `progress` runs from 0 to 1. */
export interface SolarStorm {
  /** Unit vector in which the wave travels: away from the star. */
  direction: Vector3;
  /** Middle of the swept area. */
  center: Vector3;
  /** The front starts this far before the middle and ends as far behind it. */
  reach: number;
  /** Depth of the hot part of the wave in metres. */
  thickness: number;
}

/** Pieces from this radius on give shelter. */
export const SHELTER_RADIUS = 60;
/** The wake is closed again after this many radii. */
export const WAKE_LENGTH = 14;

/** Distance of the front from the middle of the area, measured along the direction. */
export function stormFront({ reach, thickness }: SolarStorm, progress: number): number {
  // The tail has left the area at the end.
  return -reach + (2 * reach + 3 * thickness) * clamp(progress, 0, 1);
}

/** Heat of the open wave at a depth behind its front, from 0 to 1. */
export function stormProfile(depth: number, thickness: number): number {
  const x = depth / thickness;
  if (x <= 0) return 0;
  // Arrives at once and leaves slowly.
  return smoothstep(0, 0.12, x) * (x < 0.6 ? 1 : Math.exp(-(x - 0.6) * 1.5));
}

/**
 * Share of the wave that a blocker keeps away from a point, from 0 to 1. Right behind it the
 * wake is as wide as the blocker; hot gas closes it from the sides further on.
 */
export function wakeShare(
  { direction }: SolarStorm,
  { position, radius }: StormBlocker,
  x: number,
  y: number,
  z: number,
): number {
  const dx = x - position.x;
  const dy = y - position.y;
  const dz = z - position.z;
  const behind = dx * direction.x + dy * direction.y + dz * direction.z;
  const length = radius * WAKE_LENGTH;
  if (behind < -radius || behind > length) return 0;
  const square = dx * dx + dy * dy + dz * dz - behind * behind;
  const away = Math.sqrt(Math.max(square, 0)) / radius;
  if (away > 1.1) return 0;
  const t = Math.max(behind, 0) / length;
  const width = 1.05 - 0.75 * t;
  return smoothstep(width, width * 0.72, away) * smoothstep(1, 0.8, t);
}

/** Heat at a point: 0 is calm or sheltered, 1 the full force of the wave. */
export function stormHeat(
  storm: SolarStorm,
  progress: number,
  blockers: readonly StormBlocker[],
  { x, y, z }: { x: number; y: number; z: number },
): number {
  const { direction, center, thickness } = storm;
  const along =
    (x - center.x) * direction.x + (y - center.y) * direction.y + (z - center.z) * direction.z;
  const open = stormProfile(stormFront(storm, progress) - along, thickness);
  if (open <= 0) return 0;
  let free = 1;
  for (const blocker of blockers) free = Math.min(free, 1 - wakeShare(storm, blocker, x, y, z));
  return open * free;
}

/** The pieces that give shelter, largest first. Stars send the wave, so they give none. */
export function findShelter(
  obstacles: Iterable<StormBlocker>,
  bodies: Iterable<StormBlocker & { id: string }> = [],
): StormBlocker[] {
  const found: StormBlocker[] = [...bodies].filter(({ id }) => !id.startsWith('star'));
  for (const obstacle of obstacles) if (obstacle.radius >= SHELTER_RADIUS) found.push(obstacle);
  return found.sort((a, b) => b.radius - a.radius);
}
