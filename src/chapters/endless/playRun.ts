import { STEP_SECONDS } from '@/core/FixedLoop';
import { createMissionWorld } from '@/game/missionWorld';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import type { Difficulty } from '@/gameplay/CombatDirector';
import { EndlessRun } from '@/gameplay/endless/EndlessRun';
import { WAVES_PER_SECTOR } from '@/gameplay/endless/waves';

import { loadoutOfChapter } from '../playtest';
import { createSector } from './sector';

export interface RunReport {
  seed: string;
  /** Waves that were beaten, and the wave the ship was lost in, or 0. */
  waves: number;
  lostIn: number;
  score: number;
  minutes: number;
  boons: string;
  /** Seconds each wave took. */
  pace: number[];
  end: string;
}

/** Lets the bot play the endless mode until its ship is lost or it has beaten `most` waves. */
export function playRun(
  seed: string,
  difficulty: Difficulty,
  most = 5 * WAVES_PER_SECTOR,
  limitMinutes = 60,
): RunReport {
  const run = new EndlessRun(seed);
  const pace: number[] = [];
  let seconds = 0;
  let end = 'limit';
  while (run.wave < most && seconds < limitMinutes * 60) {
    const def = createSector(run);
    const loadout = loadoutOfChapter(10);
    const { world, mission } = createMissionWorld(def, loadout, difficulty);
    const pilot = new Autopilot(mission);
    let wave = run.wave;
    let since = 0;
    while (mission.status === 'running' && seconds + world.time < limitMinutes * 60) {
      world.step(pilot.read(STEP_SECONDS));
      mission.step(STEP_SECONDS);
      if (run.wave === wave) continue;
      wave = run.wave;
      pace.push(Math.round(world.time - since));
      since = world.time;
    }
    seconds += world.time;
    if (mission.status === 'won') continue;
    const alive = world.entities.filter(({ faction }) => faction === 'alien');
    end = `${mission.status} ${mission.objective?.title.en ?? ''} ${def.id} ${[
      ...new Set(alive.map(({ kind }) => kind)),
    ].join(',')}`;
    break;
  }
  return {
    seed,
    waves: run.wave,
    lostIn: end.startsWith('lost') ? run.wave + 1 : 0,
    score: run.score,
    minutes: Math.round(seconds / 6) / 10,
    boons: run.boons.join(' '),
    pace,
    end,
  };
}
