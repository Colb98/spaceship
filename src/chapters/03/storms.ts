import { SolarStorm } from '@/gameplay/hazards/SolarStorm';
import type { StormPlan } from '@/gameplay/hazards/SolarStorm';
import type { Mission, MissionMarker } from '@/gameplay/Mission';
import { nearestShelter } from '@/gameplay/shade';

import { t } from './text';

const LOOK_INTERVAL = 0.5;
/** Within this many radii of the middle the ship counts as in that very shadow. */
const INSIDE = 1.3;

/**
 * Starts the solar storms of a mission and tells the pilot about them: a radio warning, a
 * clock that runs down to the fire, and a green marker on the nearest shadow.
 */
export function startStorms(m: Mission, plan: Readonly<StormPlan>): SolarStorm {
  const { world, player } = m;
  const storm = new SolarStorm(world, plan);
  world.hazards.push(storm);
  let known: SolarStorm['phase'] = 'calm';
  let marker: MissionMarker | null = null;
  let lookAt = 0;
  const downwind = storm.sun.negate();
  m.watch(() => {
    if (storm.phase !== known) {
      known = storm.phase;
      if (known === 'warning') {
        m.deadline = storm.phaseEndsAt;
        m.say(
          'scientist',
          storm.wave === 1
            ? t(
                'Bão mặt trời sắp tới! Nấp vào bóng của khối đá lớn trước khi đồng hồ về không.',
                'Solar storm incoming! Get into the shadow of a large rock before the clock runs out.',
              )
            : t('Đợt bão mới đang tới. Tìm chỗ nấp!', 'Another storm front. Find cover!'),
          6,
        );
      } else {
        m.deadline = null;
      }
    }
    if (!storm.isDangerous) {
      if (marker) m.unmark(marker);
      marker = null;
      return;
    }
    if (world.time < lookAt) return;
    lookAt = world.time + LOOK_INTERVAL;
    const shelter = nearestShelter(world, player.position, storm.sun);
    if (marker) m.unmark(marker);
    marker = null;
    if (!shelter) return;
    const { position, radius } = shelter;
    const isSafe = !storm.isPlayerExposed;
    // In the shade of something else: nobody should leave that for another place.
    if (isSafe && m.distanceTo(position) > radius * INSIDE) return;
    // Once inside, the rings in space are enough: nobody needs an arrow to where the ship is.
    const label = isSafe ? null : t('Nấp vào đây', 'Take cover');
    marker = m.markCover(position, radius, downwind, label);
  });
  return storm;
}
