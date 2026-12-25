import { expect, it } from 'vitest';

import { STEP_SECONDS } from '@/core/FixedLoop';
import { createMissionWorld } from '@/game/missionWorld';
import { Autopilot } from '@/gameplay/bot/Autopilot';

import { findSurprises } from '../05/surprises';
import { loadoutOfChapter } from '../playtest';
import { watchSurprises } from '../surprises';
import { eclipse } from './eclipse';
import { CHAPTER_10 } from './missions';

it.each(CHAPTER_10.map((def) => [def.id, def] as const))(
  '%s hurts badly only where it drew a red shape',
  (_id, def) => {
    expect(findSurprises(def)).toEqual([]);
  },
  30_000,
);

it.each(['a', 'b', 'c'])(
  'Eclipse is fair to the very end, seed %s',
  (seed) => {
    const { world, player, mission } = createMissionWorld(
      eclipse,
      loadoutOfChapter(10),
      'normal',
      seed,
    );
    const pilot = new Autopilot(mission);
    const surprises = watchSurprises(world, player);
    let phase = 0;
    world.events.on('phaseChanged', (change) => (phase = change.phase));
    while (mission.status === 'running' && world.time < 900) {
      world.step(pilot.read(STEP_SECONDS));
      mission.step(STEP_SECONDS);
    }
    expect(phase).toBe(3);
    expect(surprises).toEqual([]);
  },
  30_000,
);
