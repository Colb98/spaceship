import { PulsarBeam } from '@/gameplay/hazards/PulsarBeam';
import type { BeamPlan } from '@/gameplay/hazards/PulsarBeam';
import type { Mission, MissionMarker } from '@/gameplay/Mission';

import { t } from './text';

/** Seconds before the beam arrives at which the marker of the cover comes up. */
const NOTICE = 6.5;
const LOOK_SECONDS = 0.4;

/**
 * Starts the lighthouse of the neutron star and helps the pilot with it: a radio message before
 * the first pass, and a marker on the nearest cover whenever the ship is in the open.
 */
export function startPulsar(m: Mission, plan: Readonly<BeamPlan>): PulsarBeam {
  const { world, player } = m;
  const beam = new PulsarBeam(world, plan);
  world.hazards.push(beam);
  let marker: MissionMarker | null = null;
  let lookAt = 0;
  let hasWarned = false;
  m.watch(() => {
    if (world.time < lookAt) return;
    lookAt = world.time + LOOK_SECONDS;
    if (marker) m.unmark(marker);
    marker = null;
    const seconds = beam.secondsUntil(player.position, world.time);
    if (!beam.isActive || seconds > NOTICE || beam.isPlayerCovered) return;
    if (!hasWarned) {
      hasWarned = true;
      m.say(
        'scientist',
        t(
          'Tia của sao neutron đang quét tới! Nấp sau bất cứ khối kim loại nào, để nó che bạn khỏi ngôi sao!',
          'The beam of the neutron star is coming round! Put any large piece of metal between yourself and that star!',
        ),
        7,
      );
    }
    const place = beam.findCover(world, player.position, player);
    if (place) marker = m.mark(place, 'objective', t('Chỗ nấp', 'Cover'));
  });
  return beam;
}
