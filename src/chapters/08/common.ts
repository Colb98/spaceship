import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { Blinker } from '@/gameplay/enemies/Blinker';
import type { Mission } from '@/gameplay/Mission';
import type { World } from '@/gameplay/World';

export const t = (vi: string, en: string): Text => ({ vi, en });

/** Unit vector from yaw (to the right of +Z) and pitch (upwards), both in degrees. */
export function heading(yaw: number, pitch = 0): Vector3 {
  const y = (yaw * Math.PI) / 180;
  const p = (pitch * Math.PI) / 180;
  return new Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
}

export function blinkers(m: Mission, count: number, at: Vector3): Blinker[] {
  return Array.from({ length: count }, (_, i) =>
    m.enter(new Blinker(), at.add(new Vector3((i - (count - 1) / 2) * 90, (i % 2) * 40, 0))),
  );
}

/** Counts the passages of the player through each portal. */
export function countPassages(m: Mission): (portalId: number) => number {
  const passages = new Map<number, number>();
  m.world.events.on('portalPassed', ({ entityId, portalId }) => {
    if (entityId === m.player.id) passages.set(portalId, (passages.get(portalId) ?? 0) + 1);
  });
  return (portalId) => passages.get(portalId) ?? 0;
}

/** True when what hit at this place was a shot that had come through a portal. */
export function wasShotThroughPortal(world: World, position: Vector3): boolean {
  return world.projectiles.pool.some(
    (shot) =>
      shot.hops > 0 &&
      shot.faction === 'player' &&
      shot.age < shot.weapon.life &&
      Vector3.DistanceSquared(shot.position, position) < 1,
  );
}
