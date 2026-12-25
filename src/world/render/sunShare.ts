import type { SystemDescription, Vec3 } from '@/world/gen/types';

/** Half width of the soft edge of a planet's shadow right behind the planet, in metres. */
const PENUMBRA = 30;

/** Share of the main star that is seen from a place past the planets, from 0 to 1. */
export function sunShare({ star, planets }: SystemDescription, place: Vec3): number {
  let sx = star.position.x - place.x;
  let sy = star.position.y - place.y;
  let sz = star.position.z - place.z;
  const distance = Math.sqrt(sx * sx + sy * sy + sz * sz);
  sx /= distance;
  sy /= distance;
  sz /= distance;
  let share = 1;
  for (const { position, radius } of planets) {
    const x = position.x - place.x;
    const y = position.y - place.y;
    const z = position.z - place.z;
    const along = x * sx + y * sy + z * sz;
    if (along < 0 || along > distance) continue;
    const miss = Math.sqrt(Math.max(x * x + y * y + z * z - along * along, 0));
    const soft = (along * star.radius) / distance + PENUMBRA;
    share = Math.min(share, Math.max(0, (miss - radius + soft) / (2 * soft)));
  }
  return share;
}
