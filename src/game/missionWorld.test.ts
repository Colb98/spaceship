import { describe, expect, it } from 'vitest';

import { CHAPTERS } from '@/campaign/campaign';
import { distance } from '@/world/gen/vec';

import { missionSystem } from './missionWorld';

const MISSIONS = Object.values(CHAPTERS).flat();

describe('mission areas', () => {
  it.each(MISSIONS.map((def) => [def.id, def] as const))(
    '%s has its places in open space',
    (_id, def) => {
      const { planets, obstacles } = missionSystem(def);
      const places = [
        { position: def.start.position, radius: 100 },
        ...def.stations.map(({ position }) => ({ position, radius: 200 })),
        ...def.clearings,
      ];
      for (const { position, radius } of places) {
        for (const planet of planets) {
          const gap = distance(position, planet.position) - planet.radius;
          expect(gap, `planet ${planet.id}`).toBeGreaterThan(radius + 300);
        }
        for (const rock of obstacles) {
          const gap = distance(position, rock.position) - rock.radius;
          expect(gap).toBeGreaterThanOrEqual(radius - 1);
        }
      }
    },
  );
});
