import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PulsarBeam } from '@/gameplay/hazards/PulsarBeam';
import type { BeamPlan } from '@/gameplay/hazards/PulsarBeam';
import type { Mission, MissionMarker } from '@/gameplay/Mission';

import { t } from './text';

/** Seconds before the beam arrives at which the marker of the cover comes up, with its sign. */
const NOTICE = 8;
const LOOK_SECONDS = 0.4;
/** Another place has to be this much closer, share and metres, before the marker moves there. */
const LOYALTY = { share: 1.5, metres: 60 } as const;
/** Metres within which cover is pointed out: as far as a ship gets in that time on boost. */
const SIGHT = 2200;
/** Within this many radii of the middle the ship counts as in that very shadow. */
const INSIDE = 1.6;

/**
 * Starts the lighthouse of the neutron star and helps the pilot with it: a radio message before
 * the first pass, and a green marker on the nearest cover until the beam has passed.
 */
export function startPulsar(m: Mission, plan: Readonly<BeamPlan>): PulsarBeam {
  const { world, player } = m;
  const beam = new PulsarBeam(world, plan);
  world.hazards.push(beam);
  let marker: MissionMarker | null = null;
  let lookAt = 0;
  let hasWarned = false;
  let place: Vector3 | null = null;
  const away = beam.star.negate();
  m.watch(() => {
    if (world.time < lookAt) return;
    lookAt = world.time + LOOK_SECONDS;
    if (marker) m.unmark(marker);
    marker = null;
    const seconds = beam.secondsUntil(player.position, world.time);
    if (!beam.isActive || seconds > NOTICE) {
      place = null;
      return;
    }
    const isSafe = beam.isPlayerCovered;
    if (!isSafe && !hasWarned) {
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
    if (!isSafe) {
      const found = beam.findCover(world, player.position, player, SIGHT);
      const reach = found ? m.distanceTo(found) * LOYALTY.share + LOYALTY.metres : Infinity;
      // The search starts at the ship: without this the marker would run along with it.
      if (!place || m.distanceTo(place) > reach) place = found;
    }
    if (!place) return;
    const radius = beam.widthOfCover(world, place, player);
    // Behind another wreck by chance: good enough, nobody has to go anywhere.
    if (isSafe && m.distanceTo(place) > radius * INSIDE) return;
    // Once inside, the rings in space are enough: nobody needs an arrow to where the ship is.
    const label = isSafe ? null : t('Nấp vào đây', 'Take cover');
    marker = m.markCover(place, radius, away, label);
  });
  return beam;
}
