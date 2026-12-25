import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { startStorms } from '@/chapters/03/storms';
import type { SectorHazard } from '@/gameplay/endless/waves';
import { GravityField } from '@/gameplay/hazards/GravityField';
import type { Well } from '@/gameplay/hazards/GravityField';
import { Storm } from '@/gameplay/hazards/Storm';
import { TideCycle } from '@/gameplay/hazards/TideCycle';
import { TurningGravity } from '@/gameplay/hazards/TurningGravity';
import type { Mission } from '@/gameplay/Mission';
import { Visibility } from '@/gameplay/Visibility';

import { ARENA_RADIUS, t } from './arena';

/** What the radio says when the place turns against the pilot: the danger and the answer. */
export const HAZARD_HINTS: Readonly<Record<SectorHazard, Text>> = {
  solarStorm: t(
    'Mặt trời sắp nổi bão! Nấp sau những khối đá lớn khi đồng hồ về không.',
    'The sun is getting restless! Be behind a large rock when the clock runs out.',
  ),
  thunder: t(
    'Mây sét kéo tới. Bay xuyên mây để nạp khiên, rồi né tia sét tìm theo.',
    'Thunderheads moving in. Fly through one to fill your shield, then dodge the bolt.',
  ),
  fog: t(
    'Sương dày quá! Dùng xung radar {nextTarget} để thấy chúng.',
    'Thick fog! Use the radar pulse {nextTarget} to find them.',
  ),
  tides: t(
    'Trọng lực ở đây đổi hướng liên tục. Vệt đỏ là đường đá rơi.',
    'Gravity keeps turning over here. Red lines show where the rocks fall.',
  ),
  wells: t(
    'Có giếng hấp dẫn! Lướt sát lõi để lấy đà, và bắn chúng khi chúng chậm lại.',
    'Gravity wells! Skim a core for speed, and shoot them while time holds them back.',
  ),
};

/** Lets the hazard of a sector loose. Returns what ends it again. */
export function startHazard(m: Mission, kind: SectorHazard): () => void {
  const { world } = m;
  switch (kind) {
    case 'solarStorm': {
      const storm = startStorms(m, { first: 14, calm: 30, warning: 12, burn: 7 });
      return () => {
        storm.isActive = false;
        // Nobody may be left with a clock that counts down to nothing.
        storm.phase = 'calm';
        storm.phaseEndsAt = Infinity;
        m.deadline = null;
      };
    }
    case 'thunder': {
      const storm = new Storm({
        clouds: ringOfPlaces(m, 6, 760).map((at, i) => ({
          at,
          radius: 150,
          charge: i * 0.12,
          gain: 0.035,
        })),
        gusts: { calm: [7, 12], push: 150 },
      });
      world.hazards.push(storm);
      return () => {
        storm.isActive = false;
      };
    }
    case 'fog': {
      const fog = new Visibility(world, 950);
      world.visibility = fog;
      return () => {
        world.visibility = null;
      };
    }
    case 'tides': {
      const gravity = new TurningGravity(Vector3.Zero(), 2400);
      const tide = new TideCycle(world, gravity, { period: 20, strength: 58, rocks: 2 });
      world.hazards.push(gravity, tide);
      return () => {
        tide.stop();
        gravity.isActive = false;
      };
    }
    case 'wells':
      return openWells(m, 3);
  }
}

/** Wells around the middle of the arena, never next to the ship. */
export function openWells(m: Mission, count: number): () => void {
  const field = GravityField.of(m.world);
  const wells: Well[] = [];
  for (const at of ringOfPlaces(m, count, 620)) {
    if (m.distanceTo(at) < 380) at.scaleInPlace(1.5);
    const plan = { position: at, core: 34, reach: 600, strength: 64, slowest: 0.3, opensIn: 3 };
    wells.push(field.open(plan));
  }
  return () => {
    for (const well of wells) well.close(2);
  };
}

function ringOfPlaces({ world: { rng } }: Mission, count: number, distance: number): Vector3[] {
  const turn = rng.range(0, Math.PI * 2);
  return Array.from({ length: count }, (_, i) => {
    const angle = turn + (i / count) * Math.PI * 2;
    const far = Math.min(distance * rng.range(0.85, 1.15), ARENA_RADIUS);
    return new Vector3(Math.sin(angle) * far, rng.range(-220, 260), Math.cos(angle) * far);
  });
}
