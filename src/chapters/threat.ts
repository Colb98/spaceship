import type { Threat } from '@/gameplay/World';

/**
 * How strong the aliens of each mission are, compared with their plans. The ship of the player
 * grows by weapons, ammunition and hulls from the workshop; without this table the late missions
 * would be over in a minute. Set with `node scripts/campaign.mjs`, see docs/chapter-guide.md.
 * Whatever is not listed stays at its plans.
 *
 * In chapter 1 the ships are slower as well (`agility`): a new pilot has to find out first how to
 * follow something with the crosshair. They are no softer for it.
 */
const THREATS: Readonly<Record<string, Threat>> = {
  '1-1': { hardness: 1, bite: 0.85, agility: 0.7 },
  '1-2': { hardness: 1, bite: 0.9, agility: 0.88 },
  '1-3': { hardness: 1, bite: 0.75, agility: 0.8 },
  '1-4': { hardness: 1.1, bite: 0.9, agility: 0.85 },
  '1-5': { hardness: 1, bite: 0.85, agility: 0.88 },

  '2-1': { hardness: 1.2, bite: 1.1 },
  '2-2': { hardness: 1.3, bite: 1.15 },
  '2-3': { hardness: 1.2, bite: 1.05 },
  '2-4': { hardness: 0.8, bite: 0.8 },
  '2-5': { hardness: 1.15, bite: 1.2 },

  '3-1': { hardness: 0.95, bite: 1.15 },
  '3-2': { hardness: 0.85, bite: 1.05 },
  '3-3': { hardness: 0.95, bite: 1.1 },
  '3-4': { hardness: 1.2, bite: 1.25 },
  '3-5': { hardness: 1.1, bite: 1.15 },

  '4-1': { hardness: 1.0, bite: 1.2 },
  '4-2': { hardness: 1.3, bite: 1.25 },
  '4-3': { hardness: 1.4, bite: 1.2 },
  '4-4': { hardness: 0.95, bite: 1.05 },
  '4-5': { hardness: 1.1, bite: 1.1 },

  '5-1': { hardness: 1.5, bite: 1.45 },
  '5-2': { hardness: 2.0, bite: 1.45 },
  '5-3': { hardness: 1.1, bite: 1.35 },
  '5-4': { hardness: 1.1, bite: 1.4 },
  '5-5': { hardness: 1.75, bite: 1.45 },

  '6-1': { hardness: 1.1, bite: 0.95 },
  '6-2': { hardness: 1, bite: 1.3 },
  '6-3': { hardness: 1.5, bite: 1.4 },
  '6-4': { hardness: 1.5, bite: 1.35 },
  '6-5': { hardness: 1.25, bite: 1.1 },

  '7-1': { hardness: 1.5, bite: 1.45 },
  '7-2': { hardness: 1.35, bite: 1.45 },
  '7-3': { hardness: 1.8, bite: 1.45 },
  '7-4': { hardness: 1.75, bite: 1.25 },
  '7-5': { hardness: 2.2, bite: 1.45 },

  '8-1': { hardness: 1.5, bite: 1.4 },
  '8-2': { hardness: 1.35, bite: 1.05 },
  '8-3': { hardness: 1.15, bite: 1.05 },
  '8-4': { hardness: 1.1, bite: 1.15 },
  '8-5': { hardness: 1.1, bite: 0.9 },

  '9-1': { hardness: 0.75, bite: 1.0 },
  '9-2': { hardness: 0.8, bite: 0.6 },
  '9-3': { hardness: 0.9, bite: 1.35 },
  '9-4': { hardness: 1.4, bite: 1.45 },
  '9-5': { hardness: 0.85, bite: 0.95 },

  '10-1': { hardness: 1.3, bite: 1.1 },
  '10-2': { hardness: 1.35, bite: 1.45 },
  '10-3': { hardness: 1.2, bite: 1 },
  '10-4': { hardness: 1.25, bite: 1.2 },
  '10-5': { hardness: 1.5, bite: 1.4 },
};

const PLAIN: Threat = { hardness: 1, bite: 1 };

export function threatOf(missionId: string): Threat {
  return THREATS[missionId] ?? PLAIN;
}
