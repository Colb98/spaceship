import { STEP_SECONDS } from '@/core/FixedLoop';
import { createMissionWorld } from '@/game/missionWorld';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import { EndlessRun } from '@/gameplay/endless/EndlessRun';
import { planSector } from '@/gameplay/endless/waves';
import type { BossKind, BossModifier } from '@/gameplay/endless/waves';

import { loadoutOfChapter } from '../playtest';
import { createSector } from './sector';

/** Whether the bot beats a boss of the endless mode in one of a few attempts, on normal. */
export function canBeat(kind: BossKind, modifiers: readonly BossModifier[]): boolean {
  return ['a', 'b', 'c'].some((seed) => {
    const run = new EndlessRun(seed);
    // The boss alone, as strong as in the second sector.
    const boss = { wave: 5, kind, modifiers, vigour: 0.72 };
    const def = createSector(run, { ...planSector(seed, 0), waves: [], boss });
    const { world, mission } = createMissionWorld(def, loadoutOfChapter(10), 'normal', seed);
    const pilot = new Autopilot(mission);
    while (mission.status === 'running' && run.wave === 0 && world.time < 900) {
      world.step(pilot.read(STEP_SECONDS));
      mission.step(STEP_SECONDS);
    }
    return run.wave > 0;
  });
}
